import type { HiddenCondition } from '../report/condition-list';
import type { ActivityRecord } from '../report/evidence-timeline';
import type { Skill } from '../report/skills';
import type { ApplicantScores } from './applicant-compare';

export type EvidenceKind =
  | '고객에게 한 질문'
  | '입력한 요청'
  | '실행한 명령'
  | '자료를 연 기록'
  | '채점 실행'
  | '제출 후 답변';

/** 세부 항목 하나의 점수와 근거 */
export interface CriterionEvidence {
  readonly name: string;
  readonly points: number;
  readonly maxPoints: number;
  readonly kind: EvidenceKind;
  /** 시작한 뒤 지난 시간. 제출한 뒤에 생긴 근거에는 없다. */
  readonly minutes: number | null;
  /** 요약하지 않은 원래 기록 */
  readonly text: string;
  /** 점수를 얻은 이유와 잃은 이유 */
  readonly explanation: string;
  readonly recordId: string;
}

/** 시험을 마치고 채점까지 끝난 지원자 한 명의 결과 */
export interface ApplicantResult extends ApplicantScores {
  readonly rubricVersion: number;
  /** YYYY-MM-DD */
  readonly finishedOn: string;
  readonly usedMinutes: number;
  /** 한 시험의 지원자는 세부 항목이 모두 같다. */
  readonly criteria: Readonly<Record<Skill, readonly CriterionEvidence[]>>;
  readonly conditions: readonly HiddenCondition[];
  /** 시각은 시작한 뒤 지난 시간으로 적는다. 예: 12분 */
  readonly records: readonly ActivityRecord[];
}

/** 시험의 지원자 목록에서 앞에 있는 사람이 먼저 온다. 점수로 순서를 정하지 않는다. */
export type ApplicantPair = readonly [ApplicantResult, ApplicantResult];

export function createApplicantHref(
  examId: string,
  applicantId: string,
): string {
  return `/company/exams/${examId}/applicants/${applicantId}`;
}
