import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  MONITOR_ALIVE_MS,
  type MonitoredAttempt,
  type MonitorMessage,
} from '@project-c/contracts';
import { hideQueryValues } from '../../database/query-error.js';
import { FlagSummaryService } from '../flags/flag-summary.service.js';
import { MonitorReader } from './monitor-reader.service.js';

/** 상태표를 다시 읽는 간격 */
const READ_MS = 500;
/** 요약이 이만큼 이어서 오래되어 있으면, 계산하던 서버가 꺼진 것으로 보고 이 서버가 계산한다. */
const MAX_OUTDATED_READS = 6;

export interface MonitorViewer {
  readonly inviteTokens: readonly string[];
  /** 밀려 있어 보내지 않았으면 false를 돌려준다. 다음에는 바뀐 것 대신 전체를 받는다. */
  readonly send: (message: MonitorMessage) => boolean;
  /** 서버가 꺼질 때 부른다. */
  readonly close: () => void;
}

interface ViewerState {
  needsSnapshot: boolean;
  sentAt: number;
}

/**
 * 현황판을 보는 사람이 있는 동안에만 상태표를 되풀이해서 읽고, 바뀐 응시자만 보낸다. 몇 명이 보든 한 번만 읽는다.
 * DB를 직접 읽으므로 API 서버가 여러 대여도 서로 알릴 필요가 없고, 놓친 알림을 되찾는 일도 없다.
 */
@Injectable()
export class MonitorFeed implements OnModuleDestroy {
  private readonly logger = new Logger(MonitorFeed.name);
  private readonly viewers = new Map<MonitorViewer, ViewerState>();
  /** 초대 토큰마다 마지막으로 읽은 것 */
  private known = new Map<
    string,
    { attempt: MonitoredAttempt; json: string }
  >();
  private readonly outdatedReads = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private isReading = false;

  constructor(
    private readonly reader: MonitorReader,
    private readonly summaries: FlagSummaryService,
  ) {}

  /** 그만 볼 때 부를 함수를 돌려준다. */
  watch(viewer: MonitorViewer): () => void {
    this.viewers.set(viewer, { needsSnapshot: true, sentAt: 0 });
    this.readSoon(0);
    return () => {
      this.viewers.delete(viewer);
      if (this.viewers.size === 0) {
        clearTimeout(this.timer);
        this.known.clear();
        this.outdatedReads.clear();
      }
    };
  }

  onModuleDestroy(): void {
    clearTimeout(this.timer);
    // 열려 있는 연결을 끊지 않으면 서버가 꺼지지 않는다.
    const viewers = [...this.viewers.keys()];
    this.viewers.clear();
    viewers.forEach(({ close }) => close());
  }

  private readSoon(delayMs: number): void {
    // 읽고 있으면 마친 다음에 새로 온 사람에게도 보낸다.
    if (!this.isReading) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.read(), delayMs);
    }
  }

  private read(): void {
    this.isReading = true;
    const startedAt = performance.now();
    this.publish()
      .then(
        () => this.hasNewViewer(),
        (error: unknown) => {
          // 보내는 것이 없으면 현황판이 끊긴 것으로 알리고 다시 연결한다.
          this.logger.error(
            `응시 현황을 읽지 못했습니다. ${hideQueryValues(error)}`,
          );
          return false;
        },
      )
      .then((shouldHurry) => {
        this.isReading = false;
        if (this.viewers.size > 0) {
          const leftMs = READ_MS - (performance.now() - startedAt);
          this.readSoon(shouldHurry ? 0 : Math.max(0, leftMs));
        }
      })
      .catch((error: unknown) => this.logger.error(hideQueryValues(error)));
  }

  /** 읽는 사이에 들어와 아직 아무것도 받지 못한 사람이 있는지 */
  private hasNewViewer(): boolean {
    return [...this.viewers.values()].some(({ sentAt }) => sentAt === 0);
  }

  private async publish(): Promise<void> {
    const viewers = [...this.viewers.keys()];
    const tokens = [
      ...new Set(viewers.flatMap(({ inviteTokens }) => inviteTokens)),
    ];
    const reading = await this.reader.read(tokens);
    const changed = this.remember(reading.attempts, reading.sessionIdsByToken);
    this.refreshOutdated(reading.outdatedIds);
    for (const viewer of viewers) {
      this.sendTo(viewer, changed, reading.serverTime);
    }
  }

  /** 바뀐 응시자의 초대 토큰을 돌려준다. */
  private remember(
    attempts: readonly MonitoredAttempt[],
    sessionIdsByToken: ReadonlyMap<string, string>,
  ): Set<string> {
    const next: typeof this.known = new Map();
    const changed = new Set<string>();
    for (const attempt of attempts) {
      const { inviteToken } = attempt;
      const json = JSON.stringify(attempt);
      const previous = this.known.get(inviteToken);
      next.set(inviteToken, { attempt, json });
      if (previous?.json === json) {
        continue;
      }
      changed.add(inviteToken);
      // 끊긴 채 시간이 지나 생기는 의심 장면은 새 사실이 들어오지 않아도 생긴다.
      if (listIssueTypes(previous?.attempt) !== listIssueTypes(attempt)) {
        this.summaries.request(sessionIdsByToken.get(inviteToken) ?? '');
      }
    }
    // 기록이 지워진 응시자는 바뀐 것만으로 알릴 수 없으므로 전체를 다시 보낸다.
    if ([...this.known.keys()].some((token) => !next.has(token))) {
      this.viewers.forEach((state) => {
        state.needsSnapshot = true;
      });
    }
    this.known = next;
    return changed;
  }

  private refreshOutdated(outdatedIds: readonly string[]): void {
    const outdated = new Set(outdatedIds);
    for (const id of this.outdatedReads.keys()) {
      if (!outdated.has(id)) {
        this.outdatedReads.delete(id);
      }
    }
    for (const id of outdated) {
      const count = (this.outdatedReads.get(id) ?? 0) + 1;
      this.outdatedReads.set(id, count);
      if (count % MAX_OUTDATED_READS === 0) {
        this.summaries.request(id);
      }
    }
  }

  private sendTo(
    viewer: MonitorViewer,
    changed: ReadonlySet<string>,
    serverTime: string,
  ): void {
    const state = this.viewers.get(viewer);
    if (!state) {
      // 읽는 사이에 나갔다.
      return;
    }
    const pick = (tokens: readonly string[]) =>
      tokens.flatMap((token) => this.known.get(token)?.attempt ?? []);
    let message: MonitorMessage | null = null;
    if (state.needsSnapshot) {
      message = {
        type: 'snapshot',
        attempts: pick(viewer.inviteTokens),
        serverTime,
      };
    } else {
      const attempts = pick(
        viewer.inviteTokens.filter((token) => changed.has(token)),
      );
      if (attempts.length > 0) {
        message = { type: 'changes', attempts, serverTime };
      } else if (Date.now() - state.sentAt >= MONITOR_ALIVE_MS) {
        message = { type: 'alive', serverTime };
      }
    }
    if (message) {
      const isSent = viewer.send(message);
      state.needsSnapshot = !isSent;
      state.sentAt = Date.now();
    }
  }
}

function listIssueTypes(attempt: MonitoredAttempt | undefined): string {
  return (attempt?.issues ?? []).map(({ type }) => type).join();
}
