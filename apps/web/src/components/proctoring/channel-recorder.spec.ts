import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ChannelRecorder, type RecordedVideo } from './channel-recorder';

let supported: (type: string) => boolean;
let recorders: FakeMediaRecorder[];
let recorded: RecordedVideo[];
let canStart: boolean;
const onFailed = vi.fn();

class FakeMediaRecorder extends EventTarget {
  static isTypeSupported = (type: string) => supported(type);
  state = 'inactive';

  constructor(
    _: MediaStream,
    readonly options: MediaRecorderOptions,
  ) {
    super();
    recorders.push(this);
  }

  start(): void {
    if (!canStart) {
      throw new Error('인코더가 없습니다.');
    }
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
  }

  /** 브라우저는 멈춘 뒤 조금 있다가 영상을 넘긴다. */
  handOver(content = '1'.repeat(1000)): void {
    this.dispatchEvent(
      Object.assign(new Event('dataavailable'), { data: new Blob([content]) }),
    );
    this.dispatchEvent(new Event('stop'));
  }
}

function record(): ChannelRecorder {
  return new ChannelRecorder({
    stream: {} as MediaStream,
    videoBitsPerSecond: 1,
    getNow: () => Date.now(),
    onRecorded: (video) => recorded.push(video),
    onFailed,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  supported = () => true;
  recorders = [];
  recorded = [];
  canStart = true;
  onFailed.mockClear();
  vi.stubGlobal('reportError', vi.fn());
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  vi.stubGlobal('navigator', { userAgentData: {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('영상의 크기는 부른 쪽이 정하고, 소리는 32kbps로 제한한다', () => {
  record();
  vi.advanceTimersByTime(10_000);
  expect(recorders).toHaveLength(2);
  for (const { options } of recorders) {
    expect(options).toMatchObject({
      videoBitsPerSecond: 1,
      audioBitsPerSecond: 32_000,
    });
  }
});

test('다음 녹화를 켠 다음에 이전 녹화를 끄고 조각을 넘긴다', () => {
  record();
  vi.advanceTimersByTime(10_000);
  expect(recorders.map(({ state }) => state)).toEqual([
    'inactive',
    'recording',
  ]);

  recorders[0].handOver();
  expect(recorded).toMatchObject([
    { startedAt: new Date(0), durationMs: 10_000 },
  ]);
});

test('멈춘 페이지에서 늦게 받은 조각에 그동안의 시간을 넣지 않는다', async () => {
  const stopping = record();
  vi.advanceTimersByTime(4000);
  const stopped = stopping.stop();
  // 다른 앱을 쓰는 동안 페이지가 멈춰 있었다.
  vi.advanceTimersByTime(60_000);
  recorders[0].handOver();
  await stopped;

  expect(recorded).toMatchObject([{ durationMs: 4000 }]);
});

test('Chrome은 WebM으로, iPhone은 WebM을 지원해도 MP4로 녹화한다', () => {
  record();
  vi.stubGlobal('navigator', {});
  record();
  supported = (type) => type === 'video/mp4';
  record();

  expect(recorders.map(({ options }) => options.mimeType)).toEqual([
    'video/webm;codecs=vp9,opus',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
  ]);
});

test('녹화하는 동안 기기의 시계가 바뀌어도 길이가 맞다', () => {
  record();
  vi.advanceTimersByTime(5000);
  vi.setSystemTime(Date.now() + 60_000);
  vi.advanceTimersByTime(5000);
  recorders[0].handOver();

  expect(recorded).toMatchObject([
    { startedAt: new Date(0), durationMs: 10_000 },
  ]);
});

test('브라우저가 먼저 멈춘 녹화도 마지막 조각을 받을 때까지 기다린다', async () => {
  const stopping = record();
  vi.advanceTimersByTime(3000);
  recorders[0].state = 'inactive';
  let isStopped = false;
  const stopped = stopping.stop().then(() => {
    isStopped = true;
  });
  await vi.advanceTimersByTimeAsync(5000);
  expect(isStopped).toBe(false);

  recorders[0].handOver();
  await stopped;
  expect(recorded).toMatchObject([{ durationMs: 3000 }]);
});

test('영상을 만들지 못하면 한 번만 알리고 이전 녹화를 늘리지 않는다', async () => {
  record();
  canStart = false;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(onFailed).toHaveBeenCalledOnce();
  expect(recorders[0].state).toBe('inactive');

  onFailed.mockClear();
  record();
  await vi.advanceTimersByTimeAsync(0);
  expect(onFailed).toHaveBeenCalledOnce();

  onFailed.mockClear();
  canStart = true;
  record();
  recorders.at(-1)?.dispatchEvent(new Event('error'));
  await vi.advanceTimersByTimeAsync(0);
  expect(onFailed).toHaveBeenCalledOnce();

  onFailed.mockClear();
  record();
  const silent = recorders.at(-1);
  await vi.advanceTimersByTimeAsync(10_000);
  silent?.handOver('');
  await vi.advanceTimersByTimeAsync(0);
  expect(onFailed).toHaveBeenCalledOnce();
});

test('화면 없이 머리말만 있는 조각은 넘기지 않고 다음 녹화를 이어 간다', async () => {
  const header = '1'.repeat(110);
  record();
  await vi.advanceTimersByTimeAsync(10_000);
  recorders[0].handOver(header);
  await vi.advanceTimersByTimeAsync(10_000);
  recorders[1].handOver();
  expect(recorded).toMatchObject([{ startedAt: new Date(10_000) }]);
  expect(onFailed).not.toHaveBeenCalled();

  // 띄엄띄엄 생긴 것은 세지 않고, 이어지면 다시 연결하게 알린다.
  for (const index of [2, 3]) {
    await vi.advanceTimersByTimeAsync(10_000);
    recorders[index].handOver(header);
  }
  await vi.advanceTimersByTimeAsync(0);
  expect(onFailed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(10_000);
  recorders[4].handOver(header);
  await vi.advanceTimersByTimeAsync(0);
  expect(onFailed).toHaveBeenCalledOnce();
  expect(recorded).toHaveLength(1);
});

test('앞당겨 끊으면 지금까지 찍은 것을 넘기고, 다음 조각은 다시 10초를 채운다', () => {
  const recorder = record();
  vi.advanceTimersByTime(4000);
  recorder.cut();
  expect(recorders.map(({ state }) => state)).toEqual([
    'inactive',
    'recording',
  ]);
  recorders[0].handOver();
  expect(recorded).toMatchObject([
    { startedAt: new Date(0), durationMs: 4000 },
  ]);

  vi.advanceTimersByTime(9999);
  expect(recorders).toHaveLength(2);
  vi.advanceTimersByTime(1);
  expect(recorders).toHaveLength(3);
});

test('막 시작한 조각은 1초를 채운 다음에 한 번만 끊고, 그만둔 뒤에는 끊지 않는다', () => {
  const recorder = record();
  vi.advanceTimersByTime(300);
  recorder.cut();
  recorder.cut();
  expect(recorders).toHaveLength(1);
  vi.advanceTimersByTime(700);
  expect(recorders).toHaveLength(2);

  recorder.cut();
  recorder.stop().catch(() => undefined);
  recorder.cut();
  vi.advanceTimersByTime(20_000);
  expect(recorders).toHaveLength(2);
});
