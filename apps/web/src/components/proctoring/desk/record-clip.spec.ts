import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { recordClip } from './record-clip';

class FakeRecorder extends EventTarget {
  static last: FakeRecorder;
  static readonly isTypeSupported = () => true;
  static byteSize = 1000;
  state = 'inactive';

  constructor() {
    super();
    FakeRecorder.last = this;
  }
  start(): void {
    this.state = 'recording';
  }
  stop(): void {
    this.state = 'inactive';
    const data = new Blob(['x'.repeat(FakeRecorder.byteSize)]);
    this.dispatchEvent(Object.assign(new Event('dataavailable'), { data }));
  }
}

const stream = {} as MediaStream;

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecorder.byteSize = 1000;
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('navigator', {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('정한 시간만큼 찍은 영상을 돌려준다', async () => {
  const recording = recordClip(stream, 10_000, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(9_999);
  expect(FakeRecorder.last.state).toBe('recording');
  await vi.advanceTimersByTimeAsync(1);

  expect((await recording).size).toBe(1000);
});

test('도중에 그만두거나, 카메라가 끊기거나, 화면이 비어 있으면 실패한다', async () => {
  const leaving = new AbortController();
  const left = recordClip(stream, 10_000, leaving.signal);
  leaving.abort();
  await expect(left).rejects.toThrow('끝까지');

  const cut = recordClip(stream, 10_000, new AbortController().signal);
  // 카메라가 꺼지면 브라우저가 녹화를 멈춘다.
  FakeRecorder.last.stop();
  await expect(cut).rejects.toThrow('끝까지');

  FakeRecorder.byteSize = 100;
  const blank = recordClip(stream, 10_000, new AbortController().signal);
  const failed = expect(blank).rejects.toThrow('끝까지');
  await vi.advanceTimersByTimeAsync(10_000);
  await failed;
});
