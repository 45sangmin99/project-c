import type { HiddenCondition } from './condition-list';
import type { ActivityRecord } from './evidence-timeline';
import type { SkillEvidence } from './score-evidence';
import type { Skill, SkillScores } from './skills';
import type { ImprovementTakeaway, Takeaway } from './takeaways';

/** 개인 연습 한 번의 결과 */
export interface PracticeReport {
  readonly id: string;
  readonly problemTitle: string;
  /** 예: 12월 22일 */
  readonly date: string;
  readonly timeLimitMinutes: number;
  readonly usedMinutes: number;
  /** 사용한 도구와 모델 */
  readonly tool: string;
  readonly rubricVersion: number;
  readonly scores: SkillScores;
  readonly strength: Takeaway;
  readonly improvement: ImprovementTakeaway;
  readonly evidences: Readonly<Record<Skill, SkillEvidence | null>>;
  readonly conditions: readonly HiddenCondition[];
  readonly records: readonly ActivityRecord[];
}
