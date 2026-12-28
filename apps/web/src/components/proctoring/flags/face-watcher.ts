import {
  FRONT_WINDOW_MS,
  MAX_FACE_COMPARE_GAP_MS,
  MAX_FRONT_DEGREES,
  MAX_HEAD_TURNED_MS,
  MAX_MULTIPLE_FACES_MS,
  MAX_NO_FACE_MS,
  MIN_DIFFERENT_FACE_COUNT,
  MIN_SAME_PERSON_SIMILARITY,
  MIN_TURNED_DEGREES,
  type ProctoringFlag,
} from '@project-c/contracts';
import type { FaceSample } from '../vision/face-counter';

type CountFlagType = Extract<
  ProctoringFlag['type'],
  'no-face' | 'multiple-faces'
>;
export type FaceFlagType = CountFlagType | 'different-face' | 'head-turned';

const MAX_MS: Readonly<Record<CountFlagType, number>> = {
  'no-face': MAX_NO_FACE_MS,
  'multiple-faces': MAX_MULTIPLE_FACES_MS,
};
/** 이보다 오래 세지 못했으면 앞뒤를 이어서 보지 않는다. */
const MAX_BRIDGE_MS = 2000;
/** 이만큼 얼굴이 없으면 자리를 벗어난 것으로 본다. 잠깐 고개를 돌리거나 한두 번 놓친 것은 넘긴다. */
const FACE_AWAY_MS = 3000;
/** 이보다 오래 세지 못했으면 얼굴이 있는지 모른다. 확인하지 못한 채 계속 막아 두지 않는다. */
const MAX_UNCHECKED_MS = 5000;

/** 응시자의 화면에서 바로 알 수 있는 장면을 찾는다. 담당자가 보는 장면은 저장한 값으로 서버가 따로 계산한다. */
export class FaceWatcher {
  private type: CountFlagType | null = null;
  private startedAt = 0;
  private lastAt = 0;
  /** 이어서 다르게 보인 횟수 */
  private differentCount = 0;
  private lastDifferentAt = 0;
  /** 최근 FRONT_WINDOW_MS 동안 잰 고개의 방향 */
  private yaws: { readonly takenAt: number; readonly yaw: number }[] = [];
  private turnedAt: number | null = null;
  private lastTurnedAt = 0;

  /** 기준보다 길게 이어지고 있는 장면의 종류. 없으면 null이다. */
  track(sample: FaceSample): FaceFlagType | null {
    // 하나를 알리는 동안에도 나머지를 계속 세어야 하므로 먼저 모두 부른다.
    const isDifferent = this.isDifferent(sample);
    const isTurned = this.isTurned(sample);
    const countType = this.trackCount(sample);
    if (countType) {
      return countType;
    }
    if (isDifferent) {
      return 'different-face';
    }
    return isTurned ? 'head-turned' : null;
  }

  /** 얼굴이 보이지 않아 자리를 벗어난 것으로 볼 수 있는지 */
  isAway(now: number): boolean {
    return (
      this.type === 'no-face' &&
      this.lastAt - this.startedAt >= FACE_AWAY_MS &&
      now - this.lastAt <= MAX_UNCHECKED_MS
    );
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

  /** 서버의 turned-heads.ts와 기준이 같다. 서버는 정면을 조각마다 구한다. */
  private isTurned({ takenAt, yaw }: FaceSample): boolean {
    if (yaw === null) {
      return false;
    }
    this.yaws = [
      ...this.yaws.filter((past) => past.takenAt >= takenAt - FRONT_WINDOW_MS),
      { takenAt, yaw },
    ];
    if (Math.abs(yaw - this.getFront()) <= MIN_TURNED_DEGREES) {
      this.turnedAt = null;
      return false;
    }
    if (takenAt - this.lastTurnedAt > MAX_BRIDGE_MS) {
      this.turnedAt = null;
    }
    this.turnedAt ??= takenAt;
    this.lastTurnedAt = takenAt;
    return takenAt - this.turnedAt >= MAX_HEAD_TURNED_MS;
  }

  private getFront(): number {
    const sorted = this.yaws.map(({ yaw }) => yaw).sort((a, b) => a - b);
    const middle = sorted[Math.floor(sorted.length / 2)];
    return Math.min(MAX_FRONT_DEGREES, Math.max(-MAX_FRONT_DEGREES, middle));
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
