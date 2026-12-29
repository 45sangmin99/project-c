import type {
  ProctoringFlagType,
  RecordingChannel,
  Stills,
  UnjudgedScenes,
} from '@project-c/contracts';

export type Still =
  | { readonly kind: 'photo'; readonly id: string; readonly label: string }
  | {
      readonly kind: 'video';
      readonly id: string;
      readonly label: string;
      readonly offsetMs: number;
    };

const CHANNEL_LABELS: Readonly<Record<RecordingChannel, string>> = {
  screen: '화면',
  camera: '웹캠',
  phone: '휴대폰',
};

interface StillPlan {
  readonly channels: readonly RecordingChannel[];
  /** 앞에서부터 이만큼 보여 준다. 영상이 없는 곳은 건너뛴다. */
  readonly count: 1 | 2;
  readonly hasFacePhoto?: boolean;
}

/** 무엇이 일어났는지 가장 잘 보이는 영상부터 적는다. */
const PLANS: Readonly<Record<ProctoringFlagType, StillPlan>> = {
  // 한 장으로는 다른 사람인지 알 수 없어 시작 전 얼굴 사진과 나란히 둔다.
  'different-face': { channels: ['camera'], count: 1, hasFacePhoto: true },
  'multiple-faces': { channels: ['camera', 'phone'], count: 1 },
  'window-left': { channels: ['screen'], count: 1 },
  // 새 모니터는 공유한 화면에 나오지 않는다.
  'monitor-added': { channels: ['phone', 'screen'], count: 1 },
  'head-turned': { channels: ['camera', 'phone'], count: 2 },
  // 웹캠에는 빈자리만 나온다.
  'no-face': { channels: ['phone', 'camera'], count: 1 },
  'recording-gap': { channels: ['screen', 'camera', 'phone'], count: 1 },
};

/** 영상이 하나도 없으면 비어 있다. 얼굴 사진만으로는 장면을 알 수 없다. */
export function chooseStills(
  type: ProctoringFlagType,
  { segments, facePhotoId }: Stills,
): Still[] {
  const { channels, count, hasFacePhoto = false } = PLANS[type];
  const videos = channels
    .flatMap((channel) =>
      segments
        .filter((segment) => segment.channel === channel)
        .map(({ id, offsetMs }) => ({
          kind: 'video' as const,
          id,
          label: CHANNEL_LABELS[channel],
          offsetMs,
        })),
    )
    .slice(0, count);
  return hasFacePhoto && facePhotoId !== null && videos.length > 0
    ? [{ kind: 'photo', id: facePhotoId, label: '시작 전' }, ...videos]
    : videos;
}

/** 시작한 바로 그때는 아직 아무것도 안 보일 수 있다. */
const MAX_DELAY_MS = 5000;

/**
 * 장면에서 보여 줄 순간. 이어지고 있는 장면이 길어져도 그림이 자꾸 바뀌지 않게 시작한 쪽에서 고른다.
 */
export function getStillTime({
  startedAt,
  endedAt,
}: UnjudgedScenes['longest']): string {
  const startMs = Date.parse(startedAt);
  const lengthMs = Date.parse(endedAt) - startMs;
  return new Date(
    startMs + Math.min(Math.floor(lengthMs / 2), MAX_DELAY_MS),
  ).toISOString();
}
