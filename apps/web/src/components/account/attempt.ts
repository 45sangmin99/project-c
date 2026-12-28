import type { AttemptState } from '../attempt/attempt-status';
import type { SkillScores } from '../report/skills';

/** 내 활동에 보여 주는 연습 한 번 */
export interface PracticeAttempt {
  readonly id: string;
  readonly problemId: string;
  readonly title: string;
  /** 예: 12월 22일 */
  readonly date: string;
  readonly state: AttemptState;
  readonly timeLimitMinutes: number;
  readonly usedMinutes: number;
  /** 채점을 마치지 않았으면 null이다. */
  readonly result: {
    readonly rubricVersion: number;
    readonly scores: SkillScores;
  } | null;
}
