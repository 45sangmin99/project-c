import type { ExamOpening, ExamReport } from '@project-c/contracts';
import type { AttemptState } from '../attempt/attempt-status';
import type { SkillWeights } from '../report/skills';

export interface ExamApplicant {
  readonly report?: ExamReport;
  readonly id: string;
  readonly name: string;
  /** 응시 링크에 들어가는 값. 이 브라우저에서만 만들어 본 시험이면 null이다. */
  readonly inviteToken: string | null;
  readonly state: AttemptState;
  /** 동의를 철회해 기록을 지웠는지 */
  readonly hasWithdrawn?: boolean;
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
  /** 이 평가를 연결한 채용 공고. 연결하지 않았으면 없거나 null이다. */
  readonly opening?: ExamOpening | null;
  readonly applicants: readonly ExamApplicant[];
}
