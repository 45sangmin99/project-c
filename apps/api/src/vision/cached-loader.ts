import { Logger } from '@nestjs/common';
import { ModelUnavailableError } from './errors.js';

const RETRY_DELAY_MS = 60_000;

/**
 * 처음 쓸 때 한 번만 준비한다. 실패하면 요청마다 다시 준비하지 않도록 잠시 같은
 * 오류를 돌려주고, 그 뒤의 요청에서 다시 준비한다.
 */
export class CachedLoader<T> {
  private readonly logger = new Logger(CachedLoader.name);
  private loading: Promise<T> | undefined;

  constructor(
    private readonly load: () => Promise<T>,
    private readonly retryDelayMs = RETRY_DELAY_MS,
  ) {}

  get(): Promise<T> {
    this.loading ??= this.load().catch((error: unknown) => {
      this.logger.warn(`모델을 준비하지 못했습니다. ${error}`);
      setTimeout(() => {
        this.loading = undefined;
      }, this.retryDelayMs).unref();
      throw new ModelUnavailableError('모델을 준비하지 못했습니다', {
        cause: error,
      });
    });
    return this.loading;
  }
}
