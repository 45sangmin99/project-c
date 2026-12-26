import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ChannelRecorder, type RecordedVideo } from './channel-recorder';

let supported: (type: string) => boolean;
let recorders: FakeMediaRecorder[];
let recorded: RecordedVideo[];

class FakeMediaRecorder extends EventTarget {
  static isTypeSupported = (type: string) => supported(type);
  state = 'inactive';

  constructor(
    _: MediaStream,
    readonly options: { mimeType?: string },
  ) {
    super();
    recorders.push(this);
  }

  start(): void {
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
  }

  /** 브라우저는 멈춘 뒤 조금 있다가 영상을 넘긴다. */
  handOver(): void {
    this.dispatchEvent(
      Object.assign(new Event('dataavailable'), { data: new Blob(['1']) }),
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
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  supported = () => true;
  recorders = [];
  recorded = [];
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  vi.stubGlobal('navigator', { userAgentData: {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
