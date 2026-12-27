import { FACE_SAMPLE_MS, type FaceCounts } from '@project-c/contracts';

/** Chrome과 Edge에만 있어 TypeScript의 DOM 타입에 없다. 컴퓨터에서는 두 브라우저만 받는다. */
declare class MediaStreamTrackProcessor {
  constructor(init: { readonly track: MediaStreamTrack });
  /** 읽는 것이 늦으면 오래된 장면부터 버린다. */
  readonly readable: ReadableStream<VideoFrame>;
}

export interface FaceSample {
  /** 이 컴퓨터의 시계로 잰 시각 */
  readonly takenAt: number;
  readonly count: number;
}

export type FaceCountReply =
  | { readonly success: true; readonly sample: FaceSample }
  | { readonly success: false; readonly message: string };

/** 모델을 받지 못했거나 Worker가 멈췄을 때 다시 켜기까지 기다리는 시간 */
const RETRY_MS = 10_000;
/** 가장 긴 조각(5분)이 끝난 다음에도 처음의 얼굴 수를 찾을 수 있게 넉넉하게 둔다. */
const KEEP_MS = 10 * 60 * 1000;

/**
 * 웹캠이 연결된 동안 이 컴퓨터에서 1초마다 얼굴을 센다. 영상은 이 일 때문에 밖으로 나가지 않는다.
 * 세지 못해도 응시와 녹화는 이어지고, 그동안의 얼굴 수만 비어 있다.
 */
export class FaceCounter {
  private samples: readonly FaceSample[] = [];
  private worker: Worker | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly track: MediaStreamTrack,
    private readonly onSample: (sample: FaceSample) => void,
  ) {
    this.start();
  }

  /** 카메라를 끌 때 부른다. 그때까지 센 것은 계속 읽을 수 있다. */
  close(): void {
    clearTimeout(this.retryTimer);
    this.worker?.terminate();
    this.worker = null;
  }

  /** startedAt부터 1초씩 나눠, 나눈 구간의 가운데에서 가장 가까운 때에 센 수를 돌려준다. 하나도 없으면 null이다. */
  getCounts(startedAt: number, durationMs: number): FaceCounts | null {
    const counts: FaceCounts = [];
    for (let start = 0; start < durationMs; start += FACE_SAMPLE_MS) {
      const end = Math.min(start + FACE_SAMPLE_MS, durationMs);
      counts.push(this.findCount(startedAt + (start + end) / 2));
    }
    return counts.some((count) => count !== null) ? counts : null;
  }

  private findCount(time: number): number | null {
    let nearest: FaceSample | null = null;
    let nearestMs = FACE_SAMPLE_MS;
    for (const sample of this.samples) {
      const distanceMs = Math.abs(sample.takenAt - time);
      if (distanceMs <= nearestMs) {
        nearest = sample;
        nearestMs = distanceMs;
      }
    }
    return nearest?.count ?? null;
  }

  private start(): void {
    try {
      const { readable } = new MediaStreamTrackProcessor({ track: this.track });
      const worker = new Worker(
        new URL('./face-count-worker.ts', import.meta.url),
        { type: 'module' },
      );
      this.worker = worker;
      worker.addEventListener(
        'message',
        ({ data }: MessageEvent<FaceCountReply>) => {
          if (data.success) {
            this.add(data.sample);
          } else {
            this.restart(data.message);
          }
        },
      );
      worker.addEventListener('error', ({ message }) => this.restart(message));
      worker.postMessage(readable, [readable]);
    } catch (error) {
      this.restart(String(error));
    }
  }

  private restart(reason: string): void {
    reportError(new Error(`웹캠의 얼굴을 세지 못했습니다. ${reason}`));
    this.close();
    this.retryTimer = setTimeout(() => this.start(), RETRY_MS);
  }

  private add(sample: FaceSample): void {
    this.samples = [
      ...this.samples.filter(
        ({ takenAt }) => takenAt > sample.takenAt - KEEP_MS,
      ),
      sample,
    ];
    this.onSample(sample);
  }
}
