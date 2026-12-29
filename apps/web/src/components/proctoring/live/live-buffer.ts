import type { RecordingChannel } from '@project-c/contracts';
import { ChannelRecorder } from '../channel-recorder';
import type { PlaybackSegment } from '../playback';

/** 이만큼만 담아 둔다. 그보다 앞은 서버에 올라온 녹화 영상으로 본다. */
export const BUFFER_MS = 60_000;
const SEGMENT_MS = 5000;
const VIDEO_BITS_PER_SECOND: Readonly<Record<RecordingChannel, number>> = {
  screen: 1_500_000,
  camera: 600_000,
  phone: 600_000,
};

export type BufferedSegments = Readonly<
  Record<RecordingChannel, readonly PlaybackSegment[]>
>;

export const NO_BUFFER: BufferedSegments = {
  screen: [],
  camera: [],
  phone: [],
};

interface LiveBufferOptions {
  /** 시험을 시작한 때부터 잰 지금 위치 */
  readonly getPosition: () => number;
  readonly onChange: (segments: BufferedSegments) => void;
}

/**
 * 실시간으로 받는 영상을 담당자의 브라우저에 잠깐 담아, 서버에 올라오기 전에도 되돌려 보게 한다.
 * 메모리에만 두고 화면을 닫으면 사라진다.
 */
export class LiveBuffer {
  private readonly recorders = new Map<RecordingChannel, ChannelRecorder>();
  private segments = NO_BUFFER;
  private isClosed = false;

  constructor(private readonly options: LiveBufferOptions) {}

  /** 영상이 오기 시작했을 때 부른다. 그만 담을 때 부를 함수를 돌려준다. */
  record(channel: RecordingChannel, stream: MediaStream): () => void {
    const recorder = new ChannelRecorder({
      stream,
      segmentMs: SEGMENT_MS,
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND[channel],
      getNow: this.options.getPosition,
      onRecorded: ({ video, startedAt, durationMs }) => {
        if (!this.isClosed) {
          const startMs = startedAt.getTime();
          this.add(channel, {
            id: crypto.randomUUID(),
            src: URL.createObjectURL(video),
            startMs,
            endMs: startMs + durationMs,
          });
        }
      },
      // 담지 못해도 실시간 영상과 녹화 영상은 볼 수 있다.
      onFailed: () => this.recorders.delete(channel),
    });
    this.recorders.set(channel, recorder);
    return () => {
      if (this.recorders.get(channel) === recorder) {
        this.recorders.delete(channel);
      }
      recorder.stop().catch(reportError);
    };
  }

  /** 지금까지 받은 것을 바로 볼 수 있게 한다. */
  cut(): void {
    this.recorders.forEach((recorder) => recorder.cut());
  }

  close(): void {
    this.isClosed = true;
    this.recorders.forEach((recorder) => {
      recorder.stop().catch(reportError);
    });
    this.recorders.clear();
    Object.values(this.segments).flat().forEach(discard);
    this.segments = NO_BUFFER;
  }

  private add(channel: RecordingChannel, segment: PlaybackSegment): void {
    const oldestMs = this.options.getPosition() - BUFFER_MS;
    const all = [...this.segments[channel], segment];
    all.filter(({ endMs }) => endMs < oldestMs).forEach(discard);
    this.segments = {
      ...this.segments,
      [channel]: all.filter(({ endMs }) => endMs >= oldestMs),
    };
    this.options.onChange(this.segments);
  }
}

function discard({ src }: PlaybackSegment): void {
  if (src !== undefined) {
    URL.revokeObjectURL(src);
  }
}
