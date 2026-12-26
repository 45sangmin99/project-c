const SEGMENT_MS = 10_000;

/** 앞에 있을수록 먼저 쓴다. */
const WEBM_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
const MP4_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'];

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

interface Take {
  readonly recorder: MediaRecorder;
  /** 녹화를 끄기 시작한 시각. 브라우저가 스스로 멈췄으면 null이다. */
  endedAt: number | null;
}

/**
 * 약 10초마다 녹화를 새로 시작해, 조각 하나만으로도 재생되는 파일을 만든다.
 * 다음 녹화를 먼저 켜고 이전 녹화를 끄므로 조각 사이가 비지 않는다.
 */
export class ChannelRecorder {
  private readonly mimeType = findMimeType();
  private readonly timer: ReturnType<typeof setInterval>;
  private current: Take;

  constructor(private readonly options: ChannelRecorderOptions) {
    this.current = this.record();
    this.timer = setInterval(() => {
      const previous = this.current;
      this.current = this.record();
      this.end(previous);
    }, SEGMENT_MS);
  }

  /** 마지막 조각까지 넘긴 다음에 끝난다. */
  async stop(): Promise<void> {
    clearInterval(this.timer);
    const last = this.current;
    // 공유를 끊으면 브라우저가 먼저 녹화를 멈춘다.
    if (last.recorder.state === 'inactive') {
      return;
    }
    await new Promise((resolve) => {
      last.recorder.addEventListener('stop', resolve, { once: true });
      this.end(last);
    });
  }

  private end(take: Take): void {
    take.endedAt = this.options.getNow();
    take.recorder.stop();
  }

  private record(): Take {
    const { stream, videoBitsPerSecond, getNow, onRecorded } = this.options;
    const recorder = new MediaRecorder(stream, {
      mimeType: this.mimeType,
      videoBitsPerSecond,
    });
    const take: Take = { recorder, endedAt: null };
    const startedAt = getNow();
    recorder.addEventListener('dataavailable', ({ data: video }) => {
      if (video.size > 0) {
        // 휴대폰은 다른 앱으로 넘어가면 페이지를 멈춘다. 돌아와서 받은 조각에 그동안의 시간을 넣지 않는다.
        const endedAt = take.endedAt ?? getNow();
        onRecorded({
          video,
          startedAt: new Date(startedAt),
          durationMs: Math.max(1, Math.round(endedAt - startedAt)),
        });
      }
    });
    recorder.start();
    return take;
  }
}

/** iPhone의 Safari는 버전에 따라 WebM도 지원한다고 답하지만, 모든 버전에서 되는 MP4를 쓴다. */
function findMimeType(): string | undefined {
  const isChromium = 'userAgentData' in navigator;
  const types = isChromium
    ? [...WEBM_TYPES, ...MP4_TYPES]
    : [...MP4_TYPES, ...WEBM_TYPES];
  return types.find((type) => MediaRecorder.isTypeSupported(type));
}
