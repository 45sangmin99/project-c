import { endSession, RequestError, uploadSegment } from './proctoring-api';
import {
  readEndings,
  readSegments,
  removeEnding,
  removeSegment,
  saveEnding,
  saveSegment,
  type StoredEnding,
  type StoredSegment,
} from './upload-store';

const PARALLEL_COUNT = 3;
const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

export interface UploadStatus {
  readonly pendingCount: number;
  /** 영상과 끝낸 시각을 서버가 모두 받았다. */
  readonly isComplete: boolean;
  /** 마지막 전송이 실패해 다시 보내려고 기다리는 중이다. */
  readonly isRetrying: boolean;
}

/** 영상 조각을 서버가 확인할 때까지 되풀이해서 보낸다. */
export class SegmentUploader {
  private readonly segments = new Map<string, StoredSegment>();
  private readonly endings = new Map<string, StoredEnding>();
  private readonly saves = new Set<Promise<void>>();
  private isRunning = false;
  private isRetrying = false;

  /**
   * 같은 브라우저에서 컴퓨터 화면과 휴대폰 화면을 함께 열면 저장한 영상이 섞인다.
   * isOwn으로 이 화면이 보낼 영상만 고른다.
   */
  constructor(
    private readonly onChange: (status: UploadStatus) => void,
    private readonly isOwn: (segment: StoredSegment) => boolean,
  ) {}

  /** 지난번에 보내지 못한 영상을 이어서 보낸다. */
  async resume(): Promise<void> {
    const [segments, endings] = await Promise.all([
      readSegments(),
      readEndings(),
    ]);
    segments
      .filter(this.isOwn)
      .forEach((segment) => this.segments.set(segment.id, segment));
    endings.forEach((ending) => this.endings.set(ending.sessionId, ending));
    this.run();
  }

  addSegment(segment: StoredSegment): void {
    this.segments.set(segment.id, segment);
    // 저장 공간이 부족해도 메모리에 있는 동안은 보낼 수 있다.
    const saving = saveSegment(segment).catch(reportError);
    this.saves.add(saving);
    saving
      .then(() => {
        this.saves.delete(saving);
      })
      .catch(reportError);
    this.run();
  }

  /** 넘겨받은 조각을 디스크에 다 적을 때까지 기다린다. */
  async waitForSaves(): Promise<void> {
    await Promise.all(this.saves);
  }

  /** 디스크에 적었으면 true를 돌려준다. 적지 못해도 메모리에 있는 동안은 보낸다. */
  async addEnding(ending: StoredEnding): Promise<boolean> {
    this.endings.set(ending.sessionId, ending);
    this.run();
    try {
      await saveEnding(ending);
      return true;
    } catch (error) {
      reportError(error);
      return false;
    }
  }

  private run(): void {
    this.notify();
    if (!this.isRunning) {
      this.isRunning = true;
      this.sendAll()
        .catch(reportError)
        .finally(() => {
          this.isRunning = false;
        });
    }
  }

  private async sendAll(): Promise<void> {
    let retryMs = MIN_RETRY_MS;
    while (this.segments.size + this.endings.size > 0) {
      const results = await Promise.all([
        ...[...this.endings.values()].map((ending) => this.sendEnding(ending)),
        ...[...this.segments.values()]
          .slice(0, PARALLEL_COUNT)
          .map((segment) => this.sendSegment(segment)),
      ]);
      this.isRetrying = results.includes(false);
      this.notify();
      if (this.isRetrying) {
        await waitForRetry(retryMs);
        retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
      } else {
        retryMs = MIN_RETRY_MS;
      }
    }
  }

  private async sendSegment(stored: StoredSegment): Promise<boolean> {
    const isDone = await isSent(() =>
      uploadSegment(stored.sessionId, stored.segment, stored.video),
    );
    this.segments.delete(stored.id);
    if (isDone) {
      // 디스크에 적기 전에 다 보냈으면, 적은 다음에 지워야 남지 않는다.
      await this.waitForSaves();
      await removeSegment(stored.id).catch(reportError);
    } else {
      // 계속 실패하는 조각이 다른 조각을 막지 않도록 맨 뒤로 보낸다.
      this.segments.set(stored.id, stored);
    }
    return isDone;
  }

  private async sendEnding({
    sessionId,
    endedAt,
  }: StoredEnding): Promise<boolean> {
    const isDone = await isSent(() => endSession(sessionId, { endedAt }));
    if (isDone) {
      this.endings.delete(sessionId);
      await removeEnding(sessionId).catch(reportError);
    }
    return isDone;
  }

  private notify(): void {
    this.onChange({
      pendingCount: this.segments.size,
      isComplete: this.segments.size + this.endings.size === 0,
      isRetrying: this.isRetrying,
    });
  }
}

/**
 * 다시 보내도 받지 않는 응답이면 끝난 것으로 본다. 400은 형식이 틀렸을 때, 404는 감독이 지워졌을 때,
 * 410은 감독이 끝났거나 휴대폰을 바꾼 뒤에 찍은 영상일 때다.
 */
const FINAL_STATUSES: readonly number[] = [400, 404, 410];

async function isSent(request: () => Promise<void>): Promise<boolean> {
  try {
    await request();
    return true;
  } catch (error) {
    if (
      error instanceof RequestError &&
      FINAL_STATUSES.includes(error.status)
    ) {
      reportError(error);
      return true;
    }
    return false;
  }
}

/** 네트워크가 돌아오면 남은 시간을 기다리지 않는다. */
function waitForRetry(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    function finish(): void {
      clearTimeout(timer);
      removeEventListener('online', finish);
      resolve();
    }
    const timer = setTimeout(finish, delayMs);
    addEventListener('online', finish);
  });
}
