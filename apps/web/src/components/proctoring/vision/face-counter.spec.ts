import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type FaceCountReply, FaceCounter } from './face-counter';

const START = Date.parse('2026-12-27T09:00:00.000Z');
const track = {} as MediaStreamTrack;
let workers: FakeWorker[];

class FakeWorker extends EventTarget {
  isTerminated = false;

  constructor() {
    super();
    workers.push(this);
  }

  postMessage = vi.fn();

  terminate(): void {
    this.isTerminated = true;
  }

  reply(data: FaceCountReply): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  /** START에서 seconds초 뒤에 센 것을 보낸다. */
  count(
    seconds: number,
    count: number,
    similarity: number | null = null,
    yaw: number | null = null,
  ): void {
    const takenAt = START + seconds * 1000;
    this.reply({ type: 'sample', sample: { takenAt, count, similarity, yaw } });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  workers = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal(
    'MediaStreamTrackProcessor',
    class {
      readable = {};
    },
  );
  vi.stubGlobal('reportError', vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('조각의 1초마다 가장 가까운 때에 센 수를 넣고, 세지 못한 때는 비워 둔다', () => {
  const counter = new FaceCounter(track, vi.fn());
  expect(counter.getCounts(START, 3000)).toBeNull();

  const [worker] = workers;
  [0.2, 1.25, 2.2].forEach((second, index) => worker.count(second, index));
  worker.count(6.4, 1);

  expect(counter.getCounts(START, 7050)).toEqual([
    0,
    1,
    2,
    null,
    null,
    1,
    1,
    1,
  ]);
  // 카메라를 끈 다음에 온 마지막 조각에도 넣는다.
  counter.close();
  expect(worker.isTerminated).toBe(true);
  expect(counter.getCounts(START + 1000, 2000)).toEqual([1, 2]);
});

test('셀 때마다 알리고, 가장 긴 조각에도 쓸 수 있게 두었다가 버린다', () => {
  const onSample = vi.fn();
  const counter = new FaceCounter(track, onSample);
  workers[0].count(0.5, 1);
  expect(onSample).toHaveBeenCalledWith({
    takenAt: START + 500,
    count: 1,
    similarity: null,
    yaw: null,
  });

  workers[0].count(300, 1);
  expect(counter.getCounts(START, 1000)).toEqual([1]);
  workers[0].count(700, 1);
  expect(counter.getCounts(START, 1000)).toBeNull();
});

test('모델을 받지 못하거나 Worker가 멈추면 10초 뒤에 다시 켜고, 카메라를 껐으면 켜지 않는다', () => {
  const counter = new FaceCounter(track, vi.fn());
  workers[0].count(0.5, 1);
  workers[0].reply({ type: 'stopped', message: '503' });
  expect(workers[0].isTerminated).toBe(true);
  vi.advanceTimersByTime(9999);
  expect(workers).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(workers).toHaveLength(2);
  // 멈추기 전에 센 것은 남는다.
  expect(counter.getCounts(START, 1000)).toEqual([1]);

  workers[1].dispatchEvent(new Event('error'));
  counter.close();
  vi.advanceTimersByTime(60_000);
  expect(workers).toHaveLength(2);
});

test('이 기능이 없는 브라우저에서도 녹화를 막지 않는다', () => {
  vi.stubGlobal('MediaStreamTrackProcessor', undefined);
  const counter = new FaceCounter(track, vi.fn());

  expect(counter.getCounts(START, 1000)).toBeNull();
  expect(reportError).toHaveBeenCalledOnce();
  counter.close();
});

test('비교할 사진을 Worker에 보내고, 다시 켰을 때도 보낸다', () => {
  const photo = new Blob(['얼굴']);
  const counter = new FaceCounter(track, vi.fn());
  counter.compareWith(photo);
  const request = { type: 'compare-with', photo };
  expect(workers[0].postMessage).toHaveBeenLastCalledWith(request);

  // 비교하지 못해도 세는 일은 멈추지 않는다.
  workers[0].reply({ type: 'compare-failed', message: '503' });
  expect(workers[0].isTerminated).toBe(false);
  workers[0].reply({ type: 'stopped', message: '멈춤' });
  vi.advanceTimersByTime(10_000);
  expect(workers[1].postMessage).toHaveBeenLastCalledWith(request);
});

test('고개의 방향도 얼굴을 센 때와 같은 자리에 넣는다', () => {
  const counter = new FaceCounter(track, vi.fn());
  workers[0].count(0.5, 1, null, -12);
  workers[0].count(1.5, 2);
  expect(counter.getYaws(START + 1000, 1000)).toBeNull();
  workers[0].count(2.5, 1, null, 40);

  expect(counter.getYaws(START, 3000)).toEqual([-12, null, 40]);
  expect(counter.getCounts(START, 3000)).toEqual([1, 2, 1]);
});

test('조각의 구간에서 비교한 유사도만 평균을 낸다', () => {
  const counter = new FaceCounter(track, vi.fn());
  workers[0].count(0, 1, 0.6);
  workers[0].count(5, 1);
  workers[0].count(9.9, 1, 0.4);
  workers[0].count(10, 1, 0.1);

  expect(counter.getSimilarity(START, 10_000)).toBeCloseTo(0.5);
  expect(counter.getSimilarity(START + 1000, 5000)).toBeNull();
});
