import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { VisionReply, VisionRequest } from './vision-messages';

vi.mock('../identity/photo-api', () => ({ findFacePhotos: vi.fn() }));

const image = { close: vi.fn() };
let workers: FakeWorker[];
let reply: (request: VisionRequest) => VisionReply | null;

/** 모델 대신 정해 둔 답을 돌려주는 Worker */
class FakeWorker extends EventTarget {
  isTerminated = false;
  readonly jobs: string[] = [];
  /** 비교하라고 받은 얼굴 사진의 수 */
  faceCount = 0;

  constructor() {
    super();
    workers.push(this);
  }

  postMessage(request: VisionRequest): void {
    this.jobs.push(request.job.type);
    if (request.job.type === 'compare') {
      this.faceCount = request.job.faces.length;
    }
    const data = reply(request);
    if (data) {
      queueMicrotask(() =>
        this.dispatchEvent(new MessageEvent('message', { data })),
      );
    }
  }

  terminate(): void {
    this.isTerminated = true;
  }
}

const cup = {
  classId: 11,
  score: 0.8,
  box: { x: 0.4, y: 0.4, width: 0.1, height: 0.1 },
};

async function load() {
  const { findFacePhotos } = await import('../identity/photo-api');
  return {
    ...(await import('./phone-vision')),
    findFacePhotos: vi.mocked(findFacePhotos),
  };
}

beforeEach(() => {
  vi.resetModules();
  workers = [];
  reply = ({ id, job }) => ({
    id,
    success: true,
    result:
      job.type === 'detect'
        ? { type: 'detect', detections: [cup] }
        : job.type === 'compare'
          ? { type: 'compare', similarity: 0.6 }
          : { type: 'prepare' },
  });
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('createImageBitmap', async () => image);
  vi.stubGlobal('reportError', vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('단계가 바뀌면 쓰지 않는 모델을 끄고, 같은 단계에서는 켜 둔 것을 쓴다', async () => {
  const { findObjects, prepareVision } = await load();
  prepareVision('faces');
  prepareVision('faces');
  expect(workers).toHaveLength(1);

  prepareVision('objects');
  expect(workers[0].isTerminated).toBe(true);
  expect(await findObjects('desk', new Blob())).toMatchObject([
    { name: 'object', score: 0.8 },
  ]);
  expect(workers[1].jobs).toEqual(['prepare', 'detect']);

  prepareVision(null);
  expect(workers[1].isTerminated).toBe(true);
  expect(workers).toHaveLength(2);
  // 단계를 넘어가며 끈 것은 오류가 아니다.
  await Promise.resolve();
  expect(reportError).not.toHaveBeenCalled();
});

test('모델을 받지 못하면 null을 돌려주고, 다음 사진은 새로 켜서 확인한다', async () => {
  const { findObjects } = await load();
  const succeed = reply;
  reply = ({ id }) => ({ id, success: false, message: '503' });
  expect(await findObjects('desk', new Blob())).toBeNull();
  expect(workers[0].isTerminated).toBe(true);

  reply = succeed;
  expect(await findObjects('desk', new Blob())).toHaveLength(1);
  expect(workers).toHaveLength(2);
});

test('모델을 켰는데 30초 안에 끝나지 않으면 넘어가고, 멈춘 Worker를 버린다', async () => {
  vi.useFakeTimers();
  const { findObjects } = await load();
  const succeed = reply;
  reply = (request) =>
    request.job.type === 'prepare' ? succeed(request) : null;

  const finding = findObjects('placement', new Blob());
  await vi.advanceTimersByTimeAsync(30_000);

  expect(await finding).toBeNull();
  expect(workers[0].isTerminated).toBe(true);
});

test('네트워크가 느려 30초 안에 모델을 받지 못하면 넘어가되, 받던 것은 버리지 않고 다음 사진에 쓴다', async () => {
  vi.useFakeTimers();
  const { findObjects } = await load();
  const succeed = reply;
  reply = () => null;
  const finding = findObjects('desk', new Blob());
  await vi.advanceTimersByTimeAsync(30_000);
  expect(await finding).toBeNull();
  expect(workers[0].isTerminated).toBe(false);

  reply = succeed;
  expect(await findObjects('desk', new Blob())).toHaveLength(1);
  expect(workers).toHaveLength(1);
});

test('얼굴 사진을 모두 비교해 정면 사진의 ID와 함께 남기고, 얼굴 사진이 없으면 비교하지 않는다', async () => {
  const { compareWithFacePhoto, findFacePhotos } = await load();
  const canvas = {} as HTMLCanvasElement;
  findFacePhotos.mockResolvedValueOnce({
    id: 'face-1',
    images: [new Blob(), new Blob()],
  });
  expect(await compareWithFacePhoto('session', canvas)).toEqual({
    facePhotoId: 'face-1',
    similarity: 0.6,
  });
  expect(workers[0].faceCount).toBe(2);

  findFacePhotos.mockResolvedValueOnce(null);
  expect(await compareWithFacePhoto('session', canvas)).toBeNull();
  // 얼굴 사진을 받지 못한 것은 모델의 문제가 아니므로 켜 둔 모델을 계속 쓴다.
  findFacePhotos.mockRejectedValueOnce(new Error('네트워크'));
  expect(await compareWithFacePhoto('session', canvas)).toBeNull();
  expect(workers).toHaveLength(1);
  expect(workers[0].isTerminated).toBe(false);
});
