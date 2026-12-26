import { setTimeout as sleep } from 'node:timers/promises';
import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { FoundObject } from '@project-c/contracts';
import {
  type Database,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  not,
  notExists,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { InvalidImageError, VisionBusyError } from '../../vision/errors.js';
import { VisionService } from '../../vision/vision.service.js';
import { RecordingStorage } from '../recording-storage.js';
import { areFilesClosed } from '../session-files.js';
import {
  CHECKED_KINDS,
  type CheckedKind,
  isCheckExpired,
} from './photo-check.js';
import { getPhotoKey } from './photo-key.js';

const IDLE_MS = 500;
const BUSY_RETRY_MS = 2000;
const DATABASE_RETRY_MS = 5000;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const SHUTDOWN_TIMEOUT_MS = 5000;

interface ClaimedPhoto {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: CheckedKind;
}

type CheckResult =
  | { readonly status: 'found'; readonly objects: readonly FoundObject[] }
  | { readonly status: 'unavailable' | 'unreadable' }
  /** 다른 사진이 밀려 있어 잠시 뒤에 다시 한다. */
  | { readonly status: 'busy' };

/**
 * 올라온 책상과 배치 사진에서 물건을 찾는다. 올린 요청은 기다리지 않고, 화면이 결과를 따로 묻는다.
 * 한 장에 몇 초가 걸리고 메모리를 많이 쓰므로 한 번에 한 장만 한다.
 */
@Injectable()
export class PhotoChecker implements BeforeApplicationShutdown {
  private readonly logger = new Logger(PhotoChecker.name);
  private readonly stopping = new AbortController();
  private running: Promise<void> | undefined;
  /** 같은 문제를 되풀이해서 적지 않는다. */
  private hasReported = false;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: RecordingStorage,
    private readonly vision: VisionService,
  ) {}

  /** 다른 실행에서는 돌지 않도록 main.ts와 이 기능의 테스트에서만 부른다. */
  start(): void {
    this.running ??= this.run();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    await Promise.race([
      this.running,
      sleep(SHUTDOWN_TIMEOUT_MS, undefined, { ref: false }),
    ]);
  }

  private async run(): Promise<void> {
    const { signal } = this.stopping;
    // 실패해도 사진마다 다시 해 본다. 그때도 쓸 수 없으면 확인하지 못한 것으로 적는다.
    await this.vision
      .prepareObjectModels()
      .catch((error: unknown) => this.report(error));
    while (!signal.aborted) {
      const delayMs = await this.checkNext().catch((error: unknown) => {
        this.report(error);
        return DATABASE_RETRY_MS;
      });
      await sleep(delayMs, undefined, { signal }).catch(() => undefined);
    }
  }

  /** 다음 사진을 볼 때까지 기다릴 시간을 돌려준다. */
  private async checkNext(): Promise<number> {
    const photo = await this.claim();
    if (!photo) {
      return IDLE_MS;
    }
    const result = await this.check(photo);
    await this.save(photo.id, result);
    if (result.status === 'found') {
      this.hasReported = false;
    }
    return result.status === 'busy' ? BUSY_RETRY_MS : 0;
  }

  /**
   * 서버가 여러 대여도 한 사진을 한 번만 꺼낸다. 확인하다 서버가 꺼진 사진은 기한이 지나 넘어간다.
   * 사진을 폐기한 감독은 건너뛴다.
   */
  private async claim(): Promise<ClaimedPhoto | undefined> {
    const next = this.db
      .select({ id: proctoringPhotos.id })
      .from(proctoringPhotos)
      .where(
        and(
          inArray(proctoringPhotos.kind, [...CHECKED_KINDS]),
          isNotNull(proctoringPhotos.uploadedAt),
          isNull(proctoringPhotos.foundObjects),
          isNull(proctoringPhotos.checkFailure),
          isNull(proctoringPhotos.checkStartedAt),
          not(isCheckExpired),
          notExists(
            this.db
              .select({ id: proctoringSessions.id })
              .from(proctoringSessions)
              .where(
                and(
                  eq(proctoringSessions.id, proctoringPhotos.sessionId),
                  areFilesClosed,
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(proctoringPhotos.uploadedAt))
      .limit(1)
      .for('update', { skipLocked: true });
    const [photo] = await this.db
      .update(proctoringPhotos)
      .set({ checkStartedAt: sql`now()` })
      .where(inArray(proctoringPhotos.id, next))
      .returning({
        id: proctoringPhotos.id,
        sessionId: proctoringPhotos.sessionId,
        kind: proctoringPhotos.kind,
      });
    const kind = CHECKED_KINDS.find((checked) => checked === photo?.kind);
    return photo && kind && { ...photo, kind };
  }

  private async check({
    id,
    sessionId,
    kind,
  }: ClaimedPhoto): Promise<CheckResult> {
    try {
      const jpeg = await this.download(getPhotoKey(sessionId, id));
      const objects = await this.findObjects(kind, jpeg);
      return { status: 'found', objects };
    } catch (error) {
      if (error instanceof VisionBusyError) {
        return { status: 'busy' };
      }
      if (error instanceof InvalidImageError) {
        return { status: 'unreadable' };
      }
      this.report(error);
      return { status: 'unavailable' };
    }
  }

  private findObjects(
    kind: CheckedKind,
    jpeg: Buffer,
  ): Promise<readonly FoundObject[]> {
    switch (kind) {
      case 'desk':
        return this.vision.findDeskObjects(jpeg);
      case 'placement':
        return this.vision.findPlacementParts(jpeg);
      default:
        throw new Error(`처리하지 않은 종류: ${kind satisfies never}`);
    }
  }

  private async download(key: string): Promise<Buffer> {
    const response = await fetch(await this.storage.createDownloadUrl(key), {
      signal: AbortSignal.any([
        this.stopping.signal,
        AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      ]),
    });
    if (!response.ok) {
      throw new Error(`저장소의 응답 ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  /** 기한이 지난 뒤에 나온 결과는 버린다. 응시자는 이미 확인하지 못했다는 안내를 보고 넘어갔을 수 있다. */
  private async save(photoId: string, result: CheckResult): Promise<void> {
    await this.db
      .update(proctoringPhotos)
      .set(toColumns(result))
      .where(and(eq(proctoringPhotos.id, photoId), not(isCheckExpired)));
  }

  private report(error: unknown): void {
    if (!this.hasReported && !this.stopping.signal.aborted) {
      this.hasReported = true;
      this.logger.error(
        `책상과 배치 사진에서 물건을 찾지 못합니다. 응시자에게는 확인하지 못했다고 알리고 넘어가게 합니다. ${error}`,
      );
    }
  }
}

function toColumns(
  result: CheckResult,
): Partial<typeof proctoringPhotos.$inferInsert> {
  switch (result.status) {
    case 'found':
      return {
        foundObjects: result.objects.map(({ name, score, box }) => ({
          name,
          score,
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
        })),
      };
    case 'busy':
      return { checkStartedAt: null };
    case 'unavailable':
    case 'unreadable':
      return { checkFailure: result.status };
    default:
      throw new Error(`처리하지 않은 결과: ${result satisfies never}`);
  }
}
