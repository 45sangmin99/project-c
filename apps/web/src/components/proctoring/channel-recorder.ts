const SEGMENT_MS = 10_000;

/** 앞에 있을수록 먼저 쓴다. */
const MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
] as const;

export interface RecordedVideo {
  readonly video: Blob;
  readonly startedAt: Date;
  readonly durationMs: number;
}

interface ChannelRecorderOptions {
  readonly stream: MediaStream;
  readonly videoBitsPerSecond: number;
  /** 서버 시계에 맞춘 지금 시각 */
  readonly getNow: () => number;
  readonly onRecorded: (recorded: RecordedVideo) => void;
}

/**
 * 약 10초마다 녹화를 새로 시작해, 조각 하나만으로도 재생되는 파일을 만든다.
 * 다음 녹화를 먼저 켜고 이전 녹화를 끄므로 조각 사이가 비지 않는다.
 */
export class ChannelRecorder {
  private readonly mimeType = MIME_TYPES.find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  private readonly timer: ReturnType<typeof setInterval>;
  private current: MediaRecorder;

  constructor(private readonly options: ChannelRecorderOptions) {
    this.current = this.record();
    this.timer = setInterval(() => {
      const previous = this.current;
      this.current = this.record();
      previous.stop();
    }, SEGMENT_MS);
  }

  /** 마지막 조각까지 넘긴 다음에 끝난다. */
  async stop(): Promise<void> {
    clearInterval(this.timer);
    const last = this.current;
    // 공유를 끊으면 브라우저가 먼저 녹화를 멈춘다.
    if (last.state === 'inactive') {
      return;
    }
    await new Promise((resolve) => {
      last.addEventListener('stop', resolve, { once: true });
      last.stop();
    });
  }

  private record(): MediaRecorder {
    const { stream, videoBitsPerSecond, getNow, onRecorded } = this.options;
    const recorder = new MediaRecorder(stream, {
      mimeType: this.mimeType,
      videoBitsPerSecond,
    });
    const startedAt = getNow();
    recorder.addEventListener('dataavailable', ({ data: video }) => {
      if (video.size > 0) {
        onRecorded({
          video,
          startedAt: new Date(startedAt),
          durationMs: Math.max(1, Math.round(getNow() - startedAt)),
        });
      }
    });
    recorder.start();
    return recorder;
  }
}
