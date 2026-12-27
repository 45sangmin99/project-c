import {
  MAX_MULTIPLE_FACES_MS,
  MAX_NO_FACE_MS,
  type ProctoringFlag,
} from '@project-c/contracts';
import type { FaceSample } from '../vision/face-counter';

type FaceFlagType = Extract<
  ProctoringFlag['type'],
  'no-face' | 'multiple-faces'
>;

const MAX_MS: Readonly<Record<FaceFlagType, number>> = {
  'no-face': MAX_NO_FACE_MS,
  'multiple-faces': MAX_MULTIPLE_FACES_MS,
};
/** 이보다 오래 세지 못했으면 앞뒤를 이어서 보지 않는다. */
const MAX_BRIDGE_MS = 2000;

/** 응시자에게 바로 알릴 장면을 찾는다. 담당자가 보는 장면은 저장한 얼굴 수로 서버가 따로 계산한다. */
export class FaceWatcher {
  private type: FaceFlagType | null = null;
  private startedAt = 0;
  private lastAt = 0;

  /** 기준보다 길게 이어지고 있는 장면의 종류. 없으면 null이다. */
  track({ takenAt, count }: FaceSample): FaceFlagType | null {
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

function getType(count: number): FaceFlagType | null {
  if (count === 0) {
    return 'no-face';
  }
  return count === 1 ? null : 'multiple-faces';
}
