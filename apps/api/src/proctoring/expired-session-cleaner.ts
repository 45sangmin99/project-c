import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ProctoringService } from './proctoring.service.js';

const INTERVAL_MS = 60 * 60 * 1000;

/** 보관 기간이 지난 감독 기록을 한 시간마다 지운다. */
@Injectable()
export class ExpiredSessionCleaner implements OnApplicationShutdown {
  private readonly logger = new Logger(ExpiredSessionCleaner.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly proctoring: ProctoringService) {}

  /** 테스트와 다른 실행에서는 지우지 않도록 main.ts에서만 부른다. */
  start(): void {
    const clean = () => {
      this.clean().catch((error: unknown) => this.logger.error(error));
    };
    clean();
    this.timer = setInterval(clean, INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  private async clean(): Promise<void> {
    // 하나가 실패해도 다른 하나는 끝까지 한다.
    const [count] = await Promise.all([
      this.proctoring.deleteExpiredSessions(),
      this.proctoring.deleteLateSegments(),
    ]);
    if (count > 0) {
      this.logger.log(`보관 기간이 지난 감독 기록 ${count}개를 지웠습니다.`);
    }
  }
}
