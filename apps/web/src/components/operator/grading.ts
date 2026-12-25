import { SKILLS, type Skill } from '../report/skills';

export interface GradingCriterion {
  readonly id: string;
  readonly name: string;
  readonly maxPoints: number;
  /** 무엇을 보고 점수를 주는지 묻는 문장 */
  readonly question: string;
}

interface EvidenceBase {
  readonly id: string;
  /** 예: 9분, 검사 1, 질문 2 */
  readonly time: string;
}

/** 채점 항목의 근거로 고를 수 있는 기록 */
export type EvidenceRecord =
  | (EvidenceBase & {
      readonly type: 'action';
      /** 제목에서 이미 알 수 있으면 null이다. */
      readonly kind: string | null;
      readonly text: string;
      readonly isCode: boolean;
      readonly result: string;
    })
  | (EvidenceBase & {
      readonly type: 'answer';
      readonly kind: string;
      readonly question: string;
      readonly answer: string;
    })
  | (EvidenceBase & {
      readonly type: 'chat';
      readonly question: string;
      readonly reply: string;
    });

export type EvidenceItem =
  | EvidenceRecord
  /** 다른 역량에서 쓰는 기록이 있던 자리 */
  | { readonly type: 'skipped'; readonly time: string; readonly text: string }
  | { readonly type: 'submitted'; readonly time: string };

export interface SkillWork {
  /** 이 역량에서 무엇을 보는지 */
  readonly focus: string;
  readonly title: string;
  readonly scope: string;
  readonly items: readonly EvidenceItem[];
  /** 배점의 합은 100점이다. */
  readonly criteria: readonly GradingCriterion[];
}

/** 응시자의 신원, AI와 다른 채점자의 점수는 담지 않는다. */
export interface GradingSubmission {
  /** 화면에 그대로 보이는 번호. 예: 07 */
  readonly id: string;
  readonly problem: { readonly id: string; readonly title: string };
  readonly rubricVersion: number;
  readonly works: Readonly<Record<Skill, SkillWork>>;
}

export interface CriterionDraft {
  readonly decision: 'score' | 'unable';
  /** 잘못 적은 값도 고칠 수 있게 입력한 그대로 둔다. */
  readonly points: string;
  readonly reason: string;
  readonly recordIds: readonly string[];
}

/** 항목의 id로 찾는다. 아직 손대지 않은 항목은 없다. */
export type GradingDraft = Readonly<Partial<Record<string, CriterionDraft>>>;

const EMPTY_CRITERION: CriterionDraft = {
  decision: 'score',
  points: '',
  reason: '',
  recordIds: [],
};

export function getCriterionDraft(
  draft: GradingDraft,
  criterionId: string,
): CriterionDraft {
  return draft[criterionId] ?? EMPTY_CRITERION;
}

export type CriterionStatus = 'empty' | 'invalid' | 'scored' | 'unable';

export function getCriterionStatus(
  { maxPoints }: GradingCriterion,
  { decision, points }: CriterionDraft,
): CriterionStatus {
  if (decision === 'unable') {
    return 'unable';
  }
  const text = points.trim();
  if (text === '') {
    return 'empty';
  }
  return /^\d+$/.test(text) && Number(text) <= maxPoints ? 'scored' : 'invalid';
}

export function isCriterionDone(
  criterion: GradingCriterion,
  draft: GradingDraft,
): boolean {
  const status = getCriterionStatus(
    criterion,
    getCriterionDraft(draft, criterion.id),
  );
  return status === 'scored' || status === 'unable';
}

export function listCriteria(
  submission: GradingSubmission,
): readonly GradingCriterion[] {
  return SKILLS.flatMap((skill) => submission.works[skill].criteria);
}

export function countDone(
  criteria: readonly GradingCriterion[],
  draft: GradingDraft,
): number {
  return criteria.filter((criterion) => isCriterionDone(criterion, draft))
    .length;
}

/** 아직 다 채우지 않은 첫 역량. 모두 채웠으면 undefined다. */
export function findUnfinishedSkill(
  submission: GradingSubmission,
  draft: GradingDraft,
): Skill | undefined {
  return SKILLS.find((skill) =>
    submission.works[skill].criteria.some(
      (criterion) => !isCriterionDone(criterion, draft),
    ),
  );
}

export function isEvidenceRecord(item: EvidenceItem): item is EvidenceRecord {
  return item.type !== 'skipped' && item.type !== 'submitted';
}

export function createEvidenceId(recordId: string): string {
  return `evidence-${recordId}`;
}

export function createPointsId(criterionId: string): string {
  return `points-${criterionId}`;
}
