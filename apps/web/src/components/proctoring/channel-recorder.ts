const SEGMENT_MS = 10_000;
/** 말소리를 알아듣기에 충분한 크기. 정하지 않으면 Chrome이 100kbps 넘게 쓴다. 소리가 없는 영상에는 영향이 없다. */
const AUDIO_BITS_PER_SECOND = 32_000;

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
  /** 조각 하나의 길이. 정하지 않으면 약 10초다. */
  readonly segmentMs?: number;
  /** 서버 시계에 맞춘 지금 시각 */
  readonly getNow: () => number;
  readonly onRecorded: (recorded: RecordedVideo) => void;
  /** 브라우저가 영상을 만들지 못해 녹화를 그만뒀을 때 한 번 부른다. */
  readonly onFailed: () => void;
}

interface Take {
  readonly startedTick: number;
  readonly recorder: MediaRecorder;
  /** 브라우저가 마지막 영상까지 넘기면 끝난다. */
  readonly finished: Promise<void>;
  /** 녹화를 끈 때의 performance.now(). 아직 녹화하고 있으면 null이다. */
  endedTick: number | null;
}

/** 이만큼 녹화했는데 영상이 비어 있으면 실패한 것으로 본다. */
const MIN_FILLED_MS = 1000;
/**
 * 기기가 바쁘면 Chrome이 화면 없이 머리말만 있는 110바이트 안팎의 파일을 만들기도 한다.
 * 움직임이 없는 화면도 1KB는 넘으므로, 이보다 작으면 영상이 없는 것으로 본다.
 */
export const MIN_VIDEO_BYTES = 500;
/** 화면 없는 조각이 이만큼 이어지면 다시 시작해도 소용없는 것으로 본다. */
const MAX_BLANK_TAKES = 3;

/**
 * 약 10초마다 녹화를 새로 시작해, 조각 하나만으로도 재생되는 파일을 만든다.
 * 다음 녹화를 먼저 켜고 이전 녹화를 끄므로 조각 사이가 비지 않는다.
 */
export class ChannelRecorder {
  private readonly mimeType = findMimeType();
  private timer: ReturnType<typeof setInterval>;
  private cutTimer: ReturnType<typeof setTimeout> | undefined;
  private isStopped = false;
  private current: Take | null;
  private hasFailed = false;
  private blankCount = 0;

  constructor(private readonly options: ChannelRecorderOptions) {
    this.current = this.record();
    this.timer = this.startTimer();
  }

  /**
   * 다음 조각을 앞당겨, 지금까지 찍은 것을 바로 넘긴다. 막 시작한 조각은 비어 있을 수 있어 1초를 채운 다음에 끊는다.
   */
  cut(): void {
    if (this.isStopped || this.hasFailed || !this.current) {
      return;
    }
    clearTimeout(this.cutTimer);
    const recordedMs = performance.now() - this.current.startedTick;
    if (recordedMs < MIN_FILLED_MS) {
      this.cutTimer = setTimeout(() => this.cut(), MIN_FILLED_MS - recordedMs);
      return;
    }
    clearInterval(this.timer);
    this.timer = this.startTimer();
    this.moveOn();
  }

  private startTimer(): ReturnType<typeof setInterval> {
    return setInterval(
      () => this.moveOn(),
      this.options.segmentMs ?? SEGMENT_MS,
    );
  }

  private moveOn(): void {
    const previous = this.current;
    this.current = this.record();
    if (previous) {
      this.end(previous);
    }
  }

  /** 마지막 조각까지 넘긴 다음에 끝난다. */
  async stop(): Promise<void> {
    this.isStopped = true;
    clearInterval(this.timer);
    clearTimeout(this.cutTimer);
    if (this.current) {
      this.end(this.current);
      await this.current.finished;
    }
  }

  private end(take: Take): void {
    take.endedTick ??= performance.now();
    // 공유를 끊으면 브라우저가 먼저 녹화를 멈춘다.
    if (take.recorder.state !== 'inactive') {
      take.recorder.stop();
    }
  }

  private fail(error: unknown): void {
    if (this.hasFailed) {
      return;
    }
    this.hasFailed = true;
    reportError(error);
    clearInterval(this.timer);
    // 만드는 도중에 실패해도 부른 쪽이 이 개체를 받은 다음에 알린다.
    queueMicrotask(this.options.onFailed);
  }

  /**
   * 영상이 없는 조각을 넘기면 녹화한 것으로 기록되어 빈 구간이 감춰진다. 넘기지 않으면 빈 구간으로 남는다.
   * 다음 조각은 이미 새 녹화기로 찍고 있으므로 한두 번은 이어 간다.
   */
  private dropBlank(video: Blob): void {
    this.blankCount += 1;
    const error = new Error(`녹화한 영상이 비어 있습니다: ${video.size}바이트`);
    if (video.size === 0 || this.blankCount >= MAX_BLANK_TAKES) {
      this.fail(error);
    } else {
      reportError(error);
    }
  }

  private record(): Take | null {
    const { stream, videoBitsPerSecond, getNow, onRecorded } = this.options;
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: this.mimeType,
        videoBitsPerSecond,
        audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
      });
    } catch (error) {
      this.fail(error);
      return null;
    }
    const startedTick = performance.now();
    const take: Take = {
      startedTick,
      recorder,
      finished: new Promise((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true });
      }),
      endedTick: null,
    };
    const startedAt = getNow();
    recorder.addEventListener('error', () => {
      this.fail(new Error('브라우저가 녹화를 멈췄습니다.'));
    });
    recorder.addEventListener('dataavailable', ({ data: video }) => {
      // 휴대폰은 다른 앱으로 넘어가면 페이지를 멈춘다. 돌아와서 받은 조각에 그동안의 시간을 넣지 않는다.
      // 녹화하는 동안 기기의 시계가 바뀌어도 길이가 어긋나지 않게 시계 대신 흐른 시간을 잰다.
      const endedTick = take.endedTick ?? performance.now();
      const durationMs = Math.max(1, Math.round(endedTick - startedTick));
      if (video.size >= MIN_VIDEO_BYTES) {
        this.blankCount = 0;
        onRecorded({ video, startedAt: new Date(startedAt), durationMs });
      } else if (durationMs >= MIN_FILLED_MS) {
        this.dropBlank(video);
      }
    });
    try {
      recorder.start();
    } catch (error) {
      this.fail(error);
      return null;
    }
    return take;
  }
}

/** iPhone의 Safari는 버전에 따라 WebM도 지원한다고 답하지만, 모든 버전에서 되는 MP4를 쓴다. */
export function findMimeType(): string | undefined {
  const isChromium = 'userAgentData' in navigator;
  const types = isChromium
    ? [...WEBM_TYPES, ...MP4_TYPES]
    : [...MP4_TYPES, ...WEBM_TYPES];
  return types.find((type) => MediaRecorder.isTypeSupported(type));
}
