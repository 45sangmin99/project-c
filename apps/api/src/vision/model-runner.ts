import { once } from 'node:events';
import { extname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { Logger } from '@nestjs/common';
import { CachedLoader } from './cached-loader.js';
import { ModelUnavailableError, VisionBusyError } from './errors.js';
import { ensureFile, type RemoteFile } from './model-files.js';
import type {
  OnnxReply,
  OnnxRequest,
  OnnxWorkerOptions,
  Tensors,
} from './onnx-worker.js';

/** 테스트는 .ts를, 빌드한 서버는 .js를 실행한다. */
const WORKER_URL = new URL(
  `./onnx-worker${extname(import.meta.url)}`,
  import.meta.url,
);

export interface ModelOptions {
  readonly file: RemoteFile;
  readonly outputNames: string[];
  readonly session: OnnxWorkerOptions['session'];
  /** 처리 중인 것과 기다리는 것을 합쳐 받는 요청 수 */
  readonly maxRequests: number;
  /** 모델 받기, 기다리기, 추론을 모두 합친 요청 하나의 기한 */
  readonly timeoutMs: number;
  /** 모델을 준비하지 못했을 때 다시 준비하기까지 기다리는 시간 */
  readonly retryDelayMs?: number;
}

type Infer = (inputs: Tensors) => Promise<Tensors>;

/**
 * 모델 하나를 워커 스레드에서 돌린다. 처음 쓸 때 모델을 받고 워커를 켠다.
 * 추론은 한 번에 하나씩 차례대로 한다.
 *
 * 추론 중에 terminate()를 부르면 onnxruntime-node가 프로세스 전체를 죽인다. 그래서
 * 워커를 강제로 끄지 않는다. 추론이 끝나지 않으면 새 요청을 모두 거절하고, 서버를 다시
 * 켜야 회복된다.
 */
export class ModelRunner {
  private readonly logger = new Logger(ModelRunner.name);
  private readonly closing = new AbortController();
  private readonly worker: CachedLoader<Worker>;
  private lastInference: Promise<unknown> = Promise.resolve();
  private activeCount = 0;
  /** 기한이 지났지만 아직 끝나지 않은 요청 수 */
  private overdueCount = 0;

  constructor(private readonly options: ModelOptions) {
    this.worker = new CachedLoader(() => this.start(), options.retryDelayMs);
  }

  /**
   * 자리가 있을 때만 task를 부른다. 입력은 한 장에 몇 MB라, 만든 뒤에 거절하면 요청이
   * 몰릴 때 메모리가 부족해진다. 입력은 task 안에서 만들어 infer에 넘긴다.
   */
  async run<T>(task: (infer: Infer) => Promise<T>): Promise<T> {
    this.closing.signal.throwIfAborted();
    if (this.overdueCount > 0) {
      throw new ModelUnavailableError(
        '앞선 요청이 기한 안에 끝나지 않았습니다',
      );
    }
    if (this.activeCount >= this.options.maxRequests) {
      throw new VisionBusyError('처리할 사진이 밀려 있습니다');
    }

    const deadline = new AbortController();
    const { signal } = deadline;
    this.activeCount++;
    const running = task((inputs) => this.infer(inputs, signal)).finally(() => {
      // 기한이 지나도 하던 일이 끝날 때까지는 자리를 돌려주지 않는다.
      this.activeCount--;
      if (signal.aborted) {
        this.overdueCount--;
      }
    });
    const overdue = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    const timer = setTimeout(() => {
      this.overdueCount++;
      this.logger.error(
        '요청이 기한 안에 끝나지 않았습니다. 이 기록이 이어지면 서버를 다시 켜세요.',
      );
      deadline.abort(new ModelUnavailableError('기한 안에 끝나지 않았습니다'));
    }, this.options.timeoutMs);
    try {
      return await Promise.race([running, overdue]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** 모델을 받고 워커를 켜 둔다. 받는 데 오래 걸려도 요청의 기한에 걸리지 않는다. */
  async prepare(): Promise<void> {
    this.closing.signal.throwIfAborted();
    await this.worker.get();
  }

  /**
   * 새 요청과 기다리던 요청을 거절하고, 하던 추론을 마친 뒤 워커를 끈다. 기한이 지나면
   * 워커가 남아 있어도 돌아온다.
   */
  async close(): Promise<void> {
    this.closing.abort(new ModelUnavailableError('모델을 껐습니다'));
    const isStopped = await Promise.race([
      this.stopWorker(),
      delay(this.options.timeoutMs, false, { ref: false }),
    ]);
    if (!isStopped) {
      this.logger.error('모델이 기한 안에 꺼지지 않았습니다');
    }
  }

  private async stopWorker(): Promise<true> {
    const worker = await this.worker.current?.catch(() => undefined);
    if (worker) {
      const exited = once(worker, 'exit').catch(() => undefined);
      worker.postMessage('close' satisfies OnnxRequest);
      await exited;
    }
    return true;
  }

  /** 입력의 메모리는 워커로 넘어가므로 부른 뒤에는 쓸 수 없다. */
  private infer(inputs: Tensors, deadline: AbortSignal): Promise<Tensors> {
    const stop = AbortSignal.any([this.closing.signal, deadline]);
    const inference = this.lastInference.then(async () => {
      // 기다리는 동안 기한이 지났거나 껐으면 시작하지 않는다.
      stop.throwIfAborted();
      const worker = await this.worker.get();
      stop.throwIfAborted();
      const replied = waitForReply(worker);
      worker.postMessage(
        inputs satisfies OnnxRequest,
        Object.values(inputs).map(({ data }) => data.buffer),
      );
      const reply = await replied;
      if (!reply.success) {
        throw new ModelUnavailableError(reply.message);
      }
      return reply.outputs;
    });
    this.lastInference = inference.catch(() => undefined);
    return inference;
  }

  /** 모델을 읽어 요청을 받을 수 있게 된 워커를 돌려준다. */
  private async start(): Promise<Worker> {
    const { file, outputNames, session } = this.options;
    await ensureFile(file, this.closing.signal);
    this.closing.signal.throwIfAborted();
    const workerData: OnnxWorkerOptions = {
      modelPath: file.path,
      outputNames,
      session,
    };
    const worker = new Worker(WORKER_URL, { workerData });
    worker.on('error', (error) =>
      this.logger.error(`모델이 멈췄습니다. ${error}`),
    );
    // 모델을 다 읽으면 빈 결과가 온다.
    await waitForReply(worker);
    worker.on('exit', () => this.worker.forget());
    return worker;
  }
}

/** 답이 오기 전에 워커가 꺼지면 실패한다. */
async function waitForReply(worker: Worker): Promise<OnnxReply> {
  const settled = new AbortController();
  const { signal } = settled;
  const exited = once(worker, 'exit', { signal }).then(() => {
    throw new Error('워커가 꺼졌습니다');
  });
  try {
    const [reply] = await Promise.race([
      once(worker, 'message', { signal }),
      exited,
    ]);
    return reply;
  } catch (error) {
    throw new ModelUnavailableError('모델이 멈췄습니다', { cause: error });
  } finally {
    settled.abort();
  }
}
