import { EventEmitter } from 'node:events';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ModelUnavailableError, VisionBusyError } from './errors.js';
import { ModelRunner } from './model-runner.js';
import type { OnnxReply, OnnxRequest } from './onnx-worker.js';

// 추론이 늦거나 멈추는 상황을 만들려고 워커를 흉내 낸다. 실제 워커는
// model-runner.spec.ts에서 확인한다.

const { FakeWorker } = vi.hoisted(() => ({
  FakeWorker: { latest: undefined as FakeWorkerInstance | undefined },
}));

interface FakeWorkerInstance extends EventEmitter {
  readonly requests: OnnxRequest[];
}

vi.mock('node:worker_threads', () => ({
  Worker: class extends EventEmitter {
    readonly requests: OnnxRequest[] = [];
    constructor() {
      super();
      FakeWorker.latest = this;
    }
    postMessage(request: OnnxRequest) {
      this.requests.push(request);
    }
  },
}));
vi.mock('./model-files.js', () => ({ ensureFile: async () => {} }));

const DONE: OnnxReply = { success: true, outputs: {} };
const TIMEOUT_MS = 1_000;

let runner: ModelRunner;

beforeEach(() => {
  Logger.overrideLogger(false);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  FakeWorker.latest = undefined;
  runner = new ModelRunner({
    file: { url: '', sha256: '', path: '' },
    outputNames: [],
    session: {},
    maxRequests: 2,
    timeoutMs: TIMEOUT_MS,
  });
});

afterEach(() => {
  vi.useRealTimers();
  Logger.overrideLogger(['log', 'warn', 'error']);
});

function getWorker(): FakeWorkerInstance {
  if (!FakeWorker.latest) {
    throw new Error('워커를 켜지 않았습니다');
  }
  return FakeWorker.latest;
}

async function reply(): Promise<void> {
  await nextTurn();
  getWorker().emit('message', DONE);
  await nextTurn();
}

const infer = () => runner.run((run) => run({}));

test('자리가 없으면 할 일을 시작하지 않고 거절하고, 자리가 나면 받는다', async () => {
  const first = infer();
  const second = infer();
  const task = vi.fn(async () => undefined);

  await expect(runner.run(task)).rejects.toThrow(VisionBusyError);
  expect(task).not.toHaveBeenCalled();

  await reply();
  await reply();
  await first;
  await runner.run(task);
  expect(task).toHaveBeenCalledOnce();
  await reply();
  await second;
});

test('실패한 요청도 자리를 돌려준다', async () => {
  const fail = () => runner.run(() => Promise.reject(new Error('사진 오류')));

  for (let i = 0; i < 3; i++) {
    await expect(fail()).rejects.toThrow('사진 오류');
  }
});

test('워커에는 한 번에 하나만 넘긴다', async () => {
  const running = [infer(), infer()];
  await reply();
  expect(getWorker().requests).toHaveLength(1);

  await reply();
  expect(getWorker().requests).toHaveLength(2);

  await reply();
  await Promise.all(running);
});

test('기한이 지나면 늦은 답이 올 때까지 새 요청을 거절한다', async () => {
  const late = expect(infer()).rejects.toThrow(ModelUnavailableError);
  const waiting = expect(infer()).rejects.toThrow(ModelUnavailableError);
  await reply();

  vi.advanceTimersByTime(TIMEOUT_MS);
  await Promise.all([late, waiting]);
  // 자리가 비어도 추론이 끝나지 않았으므로 받지 않는다.
  await expect(infer()).rejects.toThrow(ModelUnavailableError);

  await reply();
  // 기다리다 기한이 지난 요청은 워커에 넘기지 않는다.
  expect(getWorker().requests).toHaveLength(1);

  const next = infer();
  await reply();
  expect(await next).toEqual({});
  expect(getWorker().requests).toHaveLength(2);
});

test('추론 중에 워커가 죽으면 그 요청만 실패하고 다음 요청에서 새로 켠다', async () => {
  const crashed = expect(infer()).rejects.toThrow(ModelUnavailableError);
  await reply();
  const deadWorker = getWorker();
  deadWorker.emit('error', new Error('메모리 부족'));
  deadWorker.emit('exit', 1);
  await crashed;

  const next = infer();
  await reply();
  await reply();

  expect(await next).toEqual({});
  expect(getWorker()).not.toBe(deadWorker);
});

test('모델을 읽다가 워커가 꺼져도 요청이 끝난다', async () => {
  const failed = expect(infer()).rejects.toThrow(ModelUnavailableError);
  await nextTurn();

  getWorker().emit('exit', 1);

  await failed;
});

test.for([
  { when: '모델을 읽는 중', replyCount: 0 },
  { when: '추론 중', replyCount: 1 },
])('$when 멈춰도 기한 안에 닫힌다', async ({ replyCount }) => {
  const running = expect(infer()).rejects.toThrow(ModelUnavailableError);
  await nextTurn();
  for (let i = 0; i < replyCount; i++) {
    await reply();
  }

  const closed = runner.close();
  await nextTurn();
  await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

  await closed;
  await running;
});

test('끄면 하던 추론만 마치고 기다리던 요청은 거절한다', async () => {
  const running = infer();
  const waiting = expect(infer()).rejects.toThrow('껐습니다');
  await reply();
  const closed = runner.close();

  await reply();
  expect(await running).toEqual({});
  await waiting;
  expect(getWorker().requests).toEqual([{}, 'close']);

  getWorker().emit('exit', 0);
  await closed;
});
