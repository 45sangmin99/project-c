import {
  FACE_SAMPLE_MS,
  type FaceCounts,
  type HeadYaws,
} from '@project-c/contracts';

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
  /** 시작 전 얼굴 사진과의 유사도. 이때 비교하지 않았거나 비교하지 못했으면 null이다. */
  readonly similarity: number | null;
  /** 고개를 옆으로 돌린 각도. 얼굴이 하나가 아니면 null이다. */
  readonly yaw: number | null;
}

export type FaceCountRequest =
  | { readonly type: 'watch'; readonly frames: ReadableStream<VideoFrame> }
  /** 비교할 시작 전 얼굴 사진 */
  | { readonly type: 'compare-with'; readonly photo: Blob };

export type FaceCountReply =
  | { readonly type: 'sample'; readonly sample: FaceSample }
  /** 더 셀 수 없다. */
  | { readonly type: 'stopped'; readonly message: string }
  /** 비교하지 못했지만 계속 센다. */
  | { readonly type: 'compare-failed'; readonly message: string };

/** 모델을 받지 못했거나 Worker가 멈췄을 때 다시 켜기까지 기다리는 시간 */
const RETRY_MS = 10_000;
/** 가장 긴 조각(5분)이 끝난 다음에도 처음의 얼굴 수를 찾을 수 있게 넉넉하게 둔다. */
const KEEP_MS = 10 * 60 * 1000;

/**
 * 웹캠이 연결된 동안 이 컴퓨터에서 1초마다 얼굴을 세고 고개의 방향을 잰다. 비교할 사진을 받으면 10초마다 비교한다.
 * 영상은 이 일 때문에 밖으로 나가지 않는다.
 * 세지 못해도 응시와 녹화는 이어지고, 그동안의 얼굴 수만 비어 있다.
 */
export class FaceCounter {
  private samples: readonly FaceSample[] = [];
  private worker: Worker | null = null;
  private photo: Blob | null = null;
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

  /** 이때부터 웹캠의 얼굴을 시작 전 얼굴 사진과 비교한다. */
  compareWith(photo: Blob): void {
    this.photo = photo;
    this.sendPhoto();
  }

  /** 그 구간에서 비교한 유사도의 평균. 비교한 적이 없으면 null이다. */
  getSimilarity(startedAt: number, durationMs: number): number | null {
    const similarities = this.samples.flatMap(({ takenAt, similarity }) =>
      similarity !== null &&
      takenAt >= startedAt &&
      takenAt < startedAt + durationMs
        ? [similarity]
        : [],
    );
    return similarities.length === 0
      ? null
      : similarities.reduce((sum, similarity) => sum + similarity, 0) /
          similarities.length;
  }

  /** 1초마다 센 얼굴 수. 하나도 세지 못했으면 null이다. */
  getCounts(startedAt: number, durationMs: number): FaceCounts | null {
    return this.pick(startedAt, durationMs, ({ count }) => count);
  }

  /** getCounts와 같은 때에 잰 고개의 방향. 하나도 재지 못했으면 null이다. */
  getYaws(startedAt: number, durationMs: number): HeadYaws | null {
    return this.pick(startedAt, durationMs, ({ yaw }) => yaw);
  }

  /** startedAt부터 1초씩 나눠, 나눈 구간의 가운데에서 가장 가까운 때에 확인한 값을 고른다. */
  private pick(
    startedAt: number,
    durationMs: number,
    getValue: (sample: FaceSample) => number | null,
  ): (number | null)[] | null {
    const values: (number | null)[] = [];
    for (let start = 0; start < durationMs; start += FACE_SAMPLE_MS) {
      const end = Math.min(start + FACE_SAMPLE_MS, durationMs);
      const sample = this.findNearest(startedAt + (start + end) / 2);
      values.push(sample && getValue(sample));
    }
    return values.some((value) => value !== null) ? values : null;
  }

  private findNearest(time: number): FaceSample | null {
    let nearest: FaceSample | null = null;
    let nearestMs = FACE_SAMPLE_MS;
    for (const sample of this.samples) {
      const distanceMs = Math.abs(sample.takenAt - time);
      if (distanceMs <= nearestMs) {
        nearest = sample;
        nearestMs = distanceMs;
      }
    }
    return nearest;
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
          if (data.type === 'sample') {
            this.add(data.sample);
          } else if (data.type === 'stopped') {
            this.restart(data.message);
          } else {
            reportError(
              new Error(`웹캠의 얼굴을 비교하지 못했습니다. ${data.message}`),
            );
          }
        },
      );
      worker.addEventListener('error', ({ message }) => this.restart(message));
      const request: FaceCountRequest = { type: 'watch', frames: readable };
      worker.postMessage(request, [readable]);
      this.sendPhoto();
    } catch (error) {
      this.restart(String(error));
    }
  }

  private sendPhoto(): void {
    if (this.photo) {
      const request: FaceCountRequest = {
        type: 'compare-with',
        photo: this.photo,
      };
      this.worker?.postMessage(request);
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
