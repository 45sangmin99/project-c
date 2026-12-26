import { setTimeout as sleep } from 'node:timers/promises';
import {
  type BeforeApplicationShutdown,
  GoneException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Database } from '@project-c/database';
import { DATABASE } from '../../database/database.module.js';
import {
  InvalidImageError,
  ModelUnavailableError,
  VisionBusyError,
} from '../../vision/errors.js';
import { VisionService } from '../../vision/vision.service.js';
import { ProctoringService } from '../proctoring.service.js';
import { assertFilesOpen } from '../session-files.js';
import {
  type Analysis,
  type QueuedSegment,
  takeSegments,
} from './analysis-queue.js';
import {
  createBlankFrame,
  extractFrames,
  UnreadableVideoError,
} from './video-frames.js';

/** 함께 처리할 조각 수. 영상을 받고 푸는 동안 얼굴을 세도록 겹친다. */
const BATCH_SIZE = 4;
const IDLE_MS = 1000;
/** 저장소나 DB에 연결하지 못했거나 얼굴을 셀 사진이 밀렸을 때 다시 해 보기까지 기다리는 시간 */
const RETRY_MS = 10_000;
/** ffmpeg나 모델은 사람이 고쳐야 할 수 있으므로 뜸하게 확인한다. */
const TOOL_CHECK_MS = 5 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const SHUTDOWN_TIMEOUT_MS = 5000;

type Problem = 'database' | 'storage' | 'tools';

/** 올라온 웹캠 조각에서 1초마다 얼굴 수를 센다. 의심 장면인지는 여기서 판단하지 않는다. */
@Injectable()
export class FaceAnalyzer implements BeforeApplicationShutdown {
  private readonly logger = new Logger(FaceAnalyzer.name);
  private readonly stopping = new AbortController();
  private running: Promise<void> | undefined;
  private areToolsReady = false;
  /** 이미 알린 문제. 풀릴 때까지 같은 문제를 다시 적지 않는다. */
  private problem: Problem | null = null;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly proctoring: ProctoringService,
    private readonly vision: VisionService,
  ) {}

  /** 테스트와 다른 실행에서는 돌지 않도록 main.ts에서만 부른다. */
  start(): void {
    this.running ??= this.run();
  }

  /** DB와 모델이 꺼지기 전에 하던 일을 마친다. 다 못 한 조각은 다음에 다시 센다. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    await Promise.race([
      this.running,
      sleep(SHUTDOWN_TIMEOUT_MS, undefined, { ref: false }),
    ]);
  }

  private async run(): Promise<void> {
    const { signal } = this.stopping;
    while (!signal.aborted) {
      const delayMs = await this.runOnce().catch((error: unknown) => {
        this.report(
          'database',
          `얼굴을 셀 영상을 DB에서 읽지 못했습니다. ${error}`,
        );
        return RETRY_MS;
      });
      await sleep(delayMs, undefined, { signal }).catch(() => undefined);
    }
  }

  /** 다음에 다시 볼 때까지 기다릴 시간을 돌려준다. */
  private async runOnce(): Promise<number> {
    if (!this.areToolsReady && !(await this.checkTools())) {
      return TOOL_CHECK_MS;
    }
    const analyses = await takeSegments(this.db, BATCH_SIZE, (segment) =>
      this.analyze(segment),
    );
    const isStuck =
      analyses.length > 0 &&
      analyses.every(({ status }) => status === 'postponed');
    if (isStuck) {
      return RETRY_MS;
    }
    this.reportRecovery();
    return analyses.length === BATCH_SIZE ? 0 : IDLE_MS;
  }

  private async analyze(segment: QueuedSegment): Promise<Analysis> {
    const { signal } = this.stopping;
    let content: Buffer;
    try {
      content = await this.download(segment);
    } catch (error) {
      if (error instanceof GoneException) {
        return { status: 'discarded' };
      }
      if (error instanceof NotFoundException) {
        return { status: 'failed' };
      }
      if (!signal.aborted) {
        this.report(
          'storage',
          `얼굴을 셀 영상을 저장소에서 받지 못했습니다. ${error}`,
        );
      }
      return { status: 'postponed' };
    }
    try {
      const faceCounts: number[] = [];
      for (const frame of await extractFrames(
        { ...segment, content },
        signal,
      )) {
        signal.throwIfAborted();
        faceCounts.push(await this.vision.countFaces(frame));
      }
      return { status: 'counted', faceCounts };
    } catch (error) {
      if (signal.aborted) {
        return { status: 'postponed' };
      }
      if (error instanceof VisionBusyError) {
        return { status: 'postponed' };
      }
      if (error instanceof ModelUnavailableError) {
        // 다음 조각을 꺼내기 전에 모델을 다시 확인하고, 여전히 쓸 수 없으면 알린다.
        this.areToolsReady = false;
        return { status: 'postponed' };
      }
      const isUnreadable =
        error instanceof UnreadableVideoError ||
        error instanceof InvalidImageError;
      // 도구가 멀쩡한데 실패했으면 이 조각의 탓이다. 그대로 두면 같은 조각을 끝없이 다시 한다.
      if (!isUnreadable && !(await this.checkTools())) {
        return { status: 'postponed' };
      }
      this.logger.warn(`조각 ${segment.id}의 얼굴을 세지 못했습니다. ${error}`);
      return { status: 'failed' };
    }
  }

  private async download({ id, sessionId }: QueuedSegment): Promise<Buffer> {
    const url = await this.proctoring.createVideoUrl(sessionId, id);
    const response = await fetch(url, {
      signal: AbortSignal.any([
        this.stopping.signal,
        AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      ]),
    });
    if (response.status === 404) {
      // 주소를 받은 다음에 폐기했으면 조각의 탓이 아니다. 폐기는 파일을 지우기 전에 적으므로 여기서 알 수 있다.
      await assertFilesOpen(this.db, sessionId);
      throw new NotFoundException();
    }
    if (!response.ok) {
      throw new Error(`저장소의 응답 ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  private async checkTools(): Promise<boolean> {
    try {
      await this.vision.countFaces(
        await createBlankFrame(this.stopping.signal),
      );
      this.areToolsReady = true;
    } catch (error) {
      if (error instanceof VisionBusyError) {
        // 다른 사진을 처리하고 있으니 모델은 쓸 수 있다.
        this.areToolsReady = true;
        return true;
      }
      this.areToolsReady = false;
      if (!this.stopping.signal.aborted) {
        this.report(
          'tools',
          `ffmpeg나 얼굴 모델을 쓸 수 없어 웹캠의 얼굴을 세지 않습니다. 의심 장면 가운데 “얼굴 없음”과 “두 명 이상”이 표시되지 않습니다. ${error}`,
        );
      }
    }
    return this.areToolsReady;
  }

  private report(problem: Problem, message: string): void {
    if (this.problem !== problem) {
      this.logger.error(message);
    }
    this.problem = problem;
  }

  private reportRecovery(): void {
    if (this.problem !== null) {
      this.logger.log('웹캠의 얼굴을 다시 세기 시작했습니다.');
      this.problem = null;
    }
  }
}
