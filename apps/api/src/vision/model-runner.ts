import { once } from 'node:events';
import { extname } from 'node:path';
import { Worker } from 'node:worker_threads';
import { Logger } from '@nestjs/common';
import { ensureFile, type RemoteFile } from './model-files.js';
import type {
  OnnxClose,
  OnnxRequest,
  OnnxResponse,
  OnnxWorkerOptions,
  Tensors,
} from './onnx-worker.js';

/** 테스트는 .ts를, 빌드한 서버는 .js를 실행한다. */
const WORKER_URL = new URL(
  `./onnx-worker${extname(import.meta.url)}`,
  import.meta.url,
);
const DEFAULT_RETRY_DELAY_MS = 60_000;

export interface ModelOptions {
  readonly file: RemoteFile;
  readonly outputNames: string[];
  readonly session: OnnxWorkerOptions['session'];
  /** 모델을 받지 못했을 때 다시 받기까지 기다리는 시간 */
  readonly retryDelayMs?: number;
}

interface Pending {
  readonly resolve: (outputs: Tensors) => void;
  readonly reject: (error: Error) => void;
}

/**
 * 모델 하나를 워커 스레드에서 돌린다. 처음 쓸 때 모델을 받고 워커를 켠다.
 * 요청은 들어온 순서대로 하나씩 처리한다.
 */
export class ModelRunner {
  private readonly logger = new Logger(ModelRunner.name);
  private readonly closing = new AbortController();
  private readonly pending = new Map<number, Pending>();
  private worker: Promise<Worker> | undefined;
  private nextId = 0;

  constructor(private readonly options: ModelOptions) {}

  /** 입력의 메모리는 워커로 넘어가므로 부른 뒤에는 쓸 수 없다. */
  async run(inputs: Tensors): Promise<Tensors> {
    this.closing.signal.throwIfAborted();
    const worker = await this.getWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const request: OnnxRequest = { id, inputs };
      worker.postMessage(
        request,
        Object.values(inputs).map(({ data }) => data.buffer),
      );
    });
  }

  /** 새 요청을 받지 않고, 받은 요청을 마친 뒤 끈다. */
  async close(): Promise<void> {
    this.closing.abort(new Error('모델을 껐습니다'));
    const worker = await this.worker?.catch(() => undefined);
    if (worker) {
      // 추론 중에 terminate()를 부르면 onnxruntime-node가 프로세스 전체를 죽인다.
      const exited = once(worker, 'exit');
      worker.postMessage('close' satisfies OnnxClose);
      await exited;
    }
  }

  private getWorker(): Promise<Worker> {
    if (!this.worker) {
      const starting = this.start();
      this.worker = starting;
      starting.catch((error: unknown) => {
        this.logger.warn(`모델을 받지 못했습니다. ${error}`);
        // 요청마다 다시 받지 않도록 잠시 같은 오류를 돌려준다.
        setTimeout(() => {
          this.worker = undefined;
        }, this.options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS).unref();
      });
    }
    return this.worker;
  }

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
    worker.on('message', (response: OnnxResponse) => this.settle(response));
    let reason = new Error('모델이 꺼졌습니다');
    worker.on('error', (error) => {
      this.logger.error(`모델이 멈췄습니다. ${error}`);
      reason = error;
    });
    // error 뒤에도 exit이 온다. 정리는 한 번만 한다.
    worker.on('exit', () => this.forgetWorker(reason));
    return worker;
  }

  private settle(response: OnnxResponse): void {
    const pending = this.pending.get(response.id);
    this.pending.delete(response.id);
    if (response.success) {
      pending?.resolve(response.outputs);
    } else {
      pending?.reject(new Error(response.message));
    }
  }

  /** 기다리던 요청은 실패로 끝내고, 다음 요청에서 워커를 새로 켠다. */
  private forgetWorker(error: Error): void {
    this.worker = undefined;
    for (const { reject } of this.pending.values()) {
      reject(error);
    }
    this.pending.clear();
  }
}
