import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { AssessmentWorkService } from '../exams/assessment-work.service.js';
import { hideQueryValues } from '../database/query-error.js';
import { FileRetentionService } from './file-retention.service.js';
import { ProctoringService } from './proctoring.service.js';

const INTERVAL_MS = 60 * 60 * 1000;

/** 보관 기간이 지난 영상과 사진, 감독 기록을 한 시간마다 지운다. */
@Injectable()
export class ExpiredSessionCleaner implements OnApplicationShutdown {
  private readonly logger = new Logger(ExpiredSessionCleaner.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly proctoring: ProctoringService,
    private readonly files: FileRetentionService,
    private readonly assessments: AssessmentWorkService,
  ) {}

  /** 테스트와 다른 실행에서는 지우지 않도록 main.ts에서만 부른다. */
  start(): void {
    const clean = () => {
      this.clean().catch((error: unknown) =>
        this.logger.error(hideQueryValues(error)),
      );
    };
    clean();
    this.timer = setInterval(clean, INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** 하나가 실패해도 나머지는 끝까지 하고, 실패한 것은 모두 적는다. */
  private async clean(): Promise<void> {
    await Promise.all([
      this.run(async () => {
        const count = await this.proctoring.deleteExpiredSessions();
        if (count > 0) {
          this.logger.log(
            `보관 기간이 지났거나 지운 감독 기록 ${count}개를 지웠습니다.`,
          );
        }
      }),
      this.run(async () => {
        const count = await this.files.discardFiles();
        if (count > 0) {
          this.logger.log(
            `감독 ${count}개의 영상과 사진을 폐기했습니다. 기록은 남아 있습니다.`,
          );
        }
      }),
      this.run(() => this.proctoring.deleteLateSegments()),
      this.run(() => this.assessments.deleteExpired()),
    ]);
  }

  private async run(task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error) {
      this.logger.error(hideQueryValues(error));
    }
  }
}
