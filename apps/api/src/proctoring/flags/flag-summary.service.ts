import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { hideQueryValues } from '../../database/query-error.js';
import { ProctoringService } from '../proctoring.service.js';
import { StatusService } from '../status/status.service.js';
import { summarizeUnjudged } from './summarize-unjudged.js';

/** 한 번 계산하면 걸린 시간의 이만큼을 쉰다. 계산할 것이 밀려도 응시자의 요청을 처리할 여유를 남긴다. */
const REST_RATIO = 3;

/**
 * 사실이 바뀐 응시의 의심 장면만 다시 계산해 상태표에 적는다. 현황판을 볼 때마다 모두를 계산하지 않게 한다.
 * 기다리는 동안 여러 번 바뀐 응시는 한 번만 계산하고, 영상을 받는 요청이 밀리지 않도록 한 명씩 한다.
 */
@Injectable()
export class FlagSummaryService implements OnModuleDestroy {
  private readonly logger = new Logger(FlagSummaryService.name);
  private readonly waiting = new Set<string>();
  private working: Promise<void> | null = null;
  private isClosed = false;

  constructor(
    private readonly status: StatusService,
    private readonly proctoring: ProctoringService,
  ) {
    status.subscribe((sessionId) => this.request(sessionId));
  }

  request(sessionId: string): void {
    if (this.isClosed) {
      return;
    }
    this.waiting.add(sessionId);
    this.start();
  }

  private start(): void {
    this.working ??= this.work().finally(() => {
      this.working = null;
      // 마지막 것을 마치는 사이에 들어온 것이 남지 않게 한다.
      if (this.waiting.size > 0) {
        this.start();
      }
    });
  }

  /** 요청받은 것을 모두 계산할 때까지 기다린다. */
  async waitForIdle(): Promise<void> {
    while (this.working) {
      await this.working;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.isClosed = true;
    this.waiting.clear();
    await this.working;
  }

  private async work(): Promise<void> {
    for (const sessionId of this.waiting) {
      // 계산하는 사이에 또 바뀌면 다시 들어와 뒤에서 한 번 더 계산한다.
      this.waiting.delete(sessionId);
      const startedAt = performance.now();
      try {
        await this.refresh(sessionId);
      } catch (error) {
        // 버전이 어긋난 채 남으므로 현황판을 보는 동안 다시 계산한다.
        this.logger.error(
          `의심 장면을 계산하지 못했습니다. ${hideQueryValues(error)}`,
        );
      }
      if (!this.isClosed) {
        await sleep((performance.now() - startedAt) * REST_RATIO);
      }
    }
  }

  private async refresh(sessionId: string): Promise<void> {
    // 계산한 다음에 읽으면 그사이에 들어온 사실을 이미 센 것으로 잘못 적을 수 있다.
    const version = await this.status.findFactsVersion(sessionId);
    const flags = await this.proctoring.findJudgedFlags(sessionId);
    if (flags) {
      await this.status.saveFlags(
        sessionId,
        version,
        flags,
        summarizeUnjudged(flags),
      );
    }
  }
}
