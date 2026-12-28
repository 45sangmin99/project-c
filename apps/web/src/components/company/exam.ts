import type { AttemptState } from '../attempt/attempt-status';
import type { SkillWeights } from '../report/skills';

export interface ExamApplicant {
  readonly id: string;
  readonly name: string;
  readonly state: AttemptState;
  /** 마친 날. YYYY-MM-DD. 마치지 않았으면 null이다. */
  readonly finishedOn: string | null;
  readonly usedMinutes: number | null;
}

export interface CompanyExam {
  readonly id: string;
  readonly name: string;
  readonly state: 'draft' | 'open' | 'closed';
  readonly problemId: string;
  readonly problemTitle: string;
  readonly timeLimitMinutes: number | null;
  /** 지원자의 화면과 웹캠을 녹화할지 */
  readonly isProctored: boolean;
  /** 시작할 수 있는 첫날과 마지막 날. YYYY-MM-DD. 아직 정하지 않았으면 null이다. */
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly weights: SkillWeights;
  readonly applicants: readonly ExamApplicant[];
}
