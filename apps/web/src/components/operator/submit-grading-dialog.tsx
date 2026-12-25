import { SKILLS, type Skill } from '../report/skills';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { ActionRow, Note } from '../ui/layout';
import {
  getCriterionDraft,
  listCriteria,
  type GradingDraft,
  type GradingSubmission,
} from './grading';

interface SubmitGradingDialogProps {
  readonly submission: GradingSubmission;
  /** 모든 항목을 채운 뒤에만 연다. */
  readonly draft: GradingDraft;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}

export function SubmitGradingDialog({
  submission,
  draft,
  isOpen,
  onClose,
  onConfirm,
}: SubmitGradingDialogProps) {
  const drafts = listCriteria(submission).map(({ id }) =>
    getCriterionDraft(draft, id),
  );
  const withoutReason = drafts.filter(
    ({ reason }) => reason.trim() === '',
  ).length;
  const withoutRecord = drafts.filter(
    ({ decision, recordIds }) => decision === 'score' && recordIds.length === 0,
  ).length;
  const missing = [
    withoutReason > 0 && `이유를 쓰지 않은 항목이 ${withoutReason}개`,
    withoutRecord > 0 && `근거를 고르지 않은 항목이 ${withoutRecord}개`,
  ].filter((text) => text !== false);

  return (
    <Dialog
      title={`제출물 ${submission.id}의 채점을 제출할까요?`}
      isOpen={isOpen}
      onClose={onClose}
    >
      <p>제출하면 점수와 이유를 고칠 수 없습니다.</p>
      <dl className="my-4 border-t border-line">
        {SKILLS.map((skill) => (
          <div
            key={skill}
            className="flex items-baseline justify-between gap-3 border-b border-line-row py-2"
          >
            <dt>{skill}</dt>
            <dd className="font-semibold text-ink tabular-nums">
              {describeSkill(submission, draft, skill)}
            </dd>
          </div>
        ))}
      </dl>
      {missing.length > 0 && <Note>{missing.join(', ')} 있습니다.</Note>}
      <ActionRow>
        <Button onClick={onClose}>계속 채점하기</Button>
        <Button variant="primary" onClick={onConfirm}>
          채점 제출하기
        </Button>
      </ActionRow>
    </Dialog>
  );
}

/** 판단할 수 없는 항목은 배점에서도 빼고, 100점으로 환산하지 않는다. */
function describeSkill(
  submission: GradingSubmission,
  draft: GradingDraft,
  skill: Skill,
): string {
  const { criteria } = submission.works[skill];
  const scored = criteria.filter(
    ({ id }) => getCriterionDraft(draft, id).decision === 'score',
  );
  const unableCount = criteria.length - scored.length;
  const points = scored.reduce(
    (sum, { id }) => sum + Number(getCriterionDraft(draft, id).points),
    0,
  );
  const maxPoints = scored.reduce((sum, item) => sum + item.maxPoints, 0);
  return [
    scored.length > 0 && `${points} / ${maxPoints}`,
    unableCount > 0 && `판단할 수 없음 ${unableCount}개`,
  ]
    .filter(Boolean)
    .join(' · ');
}
