import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RecordedVideo } from '../channel-recorder';
import { type BufferedSegments, LiveBuffer } from './live-buffer';

interface FakeRecorder {
  readonly options: { onRecorded: (recorded: RecordedVideo) => void };
  readonly cut: () => void;
  readonly stop: () => Promise<void>;
}
const recorders = vi.hoisted((): FakeRecorder[] => []);
vi.mock('../channel-recorder', () => ({
  ChannelRecorder: class {
    cut = vi.fn();
    stop = vi.fn(async () => undefined);
    constructor(readonly options: FakeRecorder['options']) {
      recorders.push(this);
    }
  },
}));

let positionMs: number;
let segments: BufferedSegments;
const revoke = vi.fn();

const handOver = (index: number, startMs: number) =>
  recorders[index].options.onRecorded({
    video: new Blob(['영상']),
    startedAt: new Date(startMs),
    durationMs: 5000,
  });

function createBuffer(): LiveBuffer {
  return new LiveBuffer({
    getPosition: () => positionMs,
    onChange: (next) => {
      segments = next;
    },
  });
}

beforeEach(() => {
  recorders.length = 0;
  positionMs = 0;
  revoke.mockReset();
  let count = 0;
  vi.stubGlobal('reportError', vi.fn());
  vi.stubGlobal('URL', {
    createObjectURL: () => `blob:${(count += 1)}`,
    revokeObjectURL: revoke,
  });
});

afterEach(() => vi.unstubAllGlobals());

test('최근 60초만 담고 지난 것은 메모리에서 지운다', () => {
  const buffer = createBuffer();
  buffer.record('screen', {} as MediaStream);
  positionMs = 5000;
  handOver(0, 0);
  positionMs = 64_000;
  handOver(0, 59_000);
  expect(segments.screen.map(({ src }) => src)).toEqual(['blob:1', 'blob:2']);

  positionMs = 69_000;
  handOver(0, 64_000);
  expect(segments.screen.map(({ src }) => src)).toEqual(['blob:2', 'blob:3']);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:1');
});

test('모든 영상을 함께 끊고, 닫으면 담은 것을 모두 지운다', () => {
  const buffer = createBuffer();
  buffer.record('screen', {} as MediaStream);
  buffer.record('camera', {} as MediaStream);
  buffer.cut();
  recorders.forEach(({ cut }) => expect(cut).toHaveBeenCalledOnce());

  handOver(0, 0);
  handOver(1, 0);
  buffer.close();
  recorders.forEach(({ stop }) => expect(stop).toHaveBeenCalledOnce());
  expect(revoke.mock.calls.flat()).toEqual(['blob:1', 'blob:2']);
  // 닫은 뒤에 마지막 조각이 와도 담지 않는다.
  handOver(0, 5000);
  expect(revoke).toHaveBeenCalledTimes(2);
  expect(segments.screen).toHaveLength(1);
});
