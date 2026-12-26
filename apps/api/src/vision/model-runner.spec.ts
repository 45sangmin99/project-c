import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type ModelOptions, ModelRunner } from './model-runner.js';
import type { Tensors } from './onnx-worker.js';

/** 입력 x의 부호를 바꿔 y로 돌려주는 ONNX 모델 */
const NEGATE_MODEL = Buffer.from(
  'CAg6NAoLCgF4EgF5IgNOZWcSAWdaEAoBeBILCgkIARIFCgMSAW5iEAoBeRILCgkIARIFCgMSAW5CBAoAEA0=',
  'base64',
);
const RETRY_DELAY_MS = 50;

let folder: string;
let runners: ModelRunner[];

beforeEach(async () => {
  Logger.overrideLogger(false);
  folder = await mkdtemp(join(tmpdir(), 'model-runner-'));
  runners = [];
});

afterEach(async () => {
  await Promise.all(runners.map((runner) => runner.close()));
  await rm(folder, { recursive: true });
  Logger.overrideLogger(['log', 'warn', 'error']);
});

function describeModel(content: Buffer): ModelOptions {
  return {
    file: {
      // 받아 둔 파일이 있으면 이 주소에 연결하지 않는다.
      url: 'http://127.0.0.1:1/model',
      sha256: createHash('sha256').update(content).digest('hex'),
      path: join(folder, 'model.onnx'),
    },
    outputNames: ['y'],
    session: { intraOpNumThreads: 1 },
    retryDelayMs: RETRY_DELAY_MS,
  };
}

function createRunner(content: Buffer): ModelRunner {
  const runner = new ModelRunner(describeModel(content));
  runners.push(runner);
  return runner;
}

const saveModel = (content: Buffer) =>
  writeFile(join(folder, 'model.onnx'), content);

const createInputs = (values: number[]): Tensors => ({
  x: {
    type: 'float32',
    data: Float32Array.from(values),
    dims: [values.length],
  },
});

test('함께 부른 요청마다 자기 결과를 받는다', async () => {
  await saveModel(NEGATE_MODEL);
  const runner = createRunner(NEGATE_MODEL);

  const results = await Promise.all([
    runner.run(createInputs([1, 2])),
    runner.run(createInputs([3])),
  ]);

  expect(results).toEqual([
    { y: { type: 'float32', data: Float32Array.of(-1, -2), dims: [2] } },
    { y: { type: 'float32', data: Float32Array.of(-3), dims: [1] } },
  ]);
});

test('입력이 잘못된 요청만 실패하고 다음 요청은 처리한다', async () => {
  await saveModel(NEGATE_MODEL);
  const runner = createRunner(NEGATE_MODEL);

  await expect(runner.run({})).rejects.toThrow();

  expect(await runner.run(createInputs([1]))).toHaveProperty('y');
});

test('모델을 받지 못하면 요청이 실패하고, 잠시 뒤에 다시 받는다', async () => {
  const runner = createRunner(NEGATE_MODEL);
  await expect(runner.run(createInputs([1]))).rejects.toThrow();

  await saveModel(NEGATE_MODEL);
  // 기다리는 동안에는 받으려 하지 않는다.
  await expect(runner.run(createInputs([1]))).rejects.toThrow();

  await vi.waitFor(async () => {
    expect(await runner.run(createInputs([1]))).toHaveProperty('y');
  });
});

test('모델을 읽지 못해도 요청만 실패한다', async () => {
  const broken = Buffer.from('모델이 아닌 내용');
  await saveModel(broken);
  const runner = createRunner(broken);

  await expect(runner.run(createInputs([1]))).rejects.toThrow();
  await expect(runner.run(createInputs([1]))).rejects.toThrow();
});

test('끄면 받은 요청은 마치고 새 요청은 받지 않는다', async () => {
  await saveModel(NEGATE_MODEL);
  const runner = createRunner(NEGATE_MODEL);
  await runner.run(createInputs([1]));
  const running = runner.run(createInputs([2]));
  // 요청이 워커로 넘어간 뒤에 끈다.
  await Promise.resolve();

  await runner.close();

  expect(await running).toHaveProperty('y');
  await expect(runner.run(createInputs([3]))).rejects.toThrow('껐습니다');
});
