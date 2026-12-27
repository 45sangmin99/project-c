import {
  MAX_FACE_COMPARE_GAP_MS,
  MAX_MULTIPLE_FACES_MS,
  MAX_NO_FACE_MS,
  MIN_DIFFERENT_FACE_COUNT,
  MIN_SAME_PERSON_SIMILARITY,
  type ProctoringFlag,
} from '@project-c/contracts';
import type { FaceSample } from '../vision/face-counter';

type CountFlagType = Extract<
  ProctoringFlag['type'],
  'no-face' | 'multiple-faces'
>;
type FaceFlagType = CountFlagType | 'different-face';

const MAX_MS: Readonly<Record<CountFlagType, number>> = {
  'no-face': MAX_NO_FACE_MS,
  'multiple-faces': MAX_MULTIPLE_FACES_MS,
};
/** 이보다 오래 세지 못했으면 앞뒤를 이어서 보지 않는다. */
const MAX_BRIDGE_MS = 2000;

/** 응시자에게 바로 알릴 장면을 찾는다. 담당자가 보는 장면은 저장한 얼굴 수로 서버가 따로 계산한다. */
export class FaceWatcher {
  private type: CountFlagType | null = null;
  private startedAt = 0;
  private lastAt = 0;
  /** 이어서 다르게 보인 횟수 */
  private differentCount = 0;
  private lastDifferentAt = 0;

  /** 기준보다 길게 이어지고 있는 장면의 종류. 없으면 null이다. */
  track(sample: FaceSample): FaceFlagType | null {
    // 다르게 보이는 것은 비교할 때마다 세어야 하므로 먼저 부른다.
    const isDifferent = this.isDifferent(sample);
    return this.trackCount(sample) ?? (isDifferent ? 'different-face' : null);
  }

  private isDifferent({ takenAt, similarity }: FaceSample): boolean {
    if (similarity === null) {
      return false;
    }
    if (similarity >= MIN_SAME_PERSON_SIMILARITY) {
      this.differentCount = 0;
      return false;
    }
    const isLinked = takenAt - this.lastDifferentAt <= MAX_FACE_COMPARE_GAP_MS;
    this.differentCount = isLinked ? this.differentCount + 1 : 1;
    this.lastDifferentAt = takenAt;
    return this.differentCount >= MIN_DIFFERENT_FACE_COUNT;
  }

  private trackCount({ takenAt, count }: FaceSample): CountFlagType | null {
    const type = getType(count);
    if (type !== this.type || takenAt - this.lastAt > MAX_BRIDGE_MS) {
      this.type = type;
      this.startedAt = takenAt;
    }
    this.lastAt = takenAt;
    return type !== null && takenAt - this.startedAt >= MAX_MS[type]
      ? type
      : null;
  }
}

function getType(count: number): CountFlagType | null {
  if (count === 0) {
    return 'no-face';
  }
  return count === 1 ? null : 'multiple-faces';
}
