import { Button, ButtonLink } from '../ui/button';
import type { GradingState } from './grading-store';

interface GradingFooterProps {
  readonly remainingCount: number;
  readonly state: GradingState;
  /** 남은 제출물이 없으면 undefined다. */
  readonly nextSubmissionId: string | undefined;
  readonly onSave: () => void;
  readonly onSubmit: () => void;
}

export function GradingFooter({
  remainingCount,
  state,
  nextSubmissionId,
  onSave,
  onSubmit,
}: GradingFooterProps) {
  const { isSubmitted, savedAt, hasUnsavedChanges } = state;
  let saveStatus = '';
  if (hasUnsavedChanges) {
    saveStatus = '저장하지 않은 내용이 있어요.';
  } else if (savedAt !== null) {
    saveStatus = `${savedAt}에 저장했어요.`;
  }
  return (
    <div className="border-t border-ink pt-4">
      <p role="status" className="text-cell">
        {isSubmitted ? (
          <>
            <strong className="font-semibold text-ink">
              채점을 제출했습니다.
            </strong>{' '}
            세 명이 모두 제출하면 다른 점수를 볼 수 있습니다.
          </>
        ) : remainingCount > 0 ? (
          <>
            <strong className="font-semibold text-ink">
              빈 항목이 {remainingCount}개 남았습니다.
            </strong>{' '}
            점수를 넣거나 판단할 수 없음을 골라야 제출됩니다.
          </>
        ) : (
          <>
            <strong className="font-semibold text-ink">
              모든 항목을 채웠습니다.
            </strong>{' '}
            제출하면 고칠 수 없습니다.
          </>
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {isSubmitted ? (
          <>
            {nextSubmissionId !== undefined && (
              <ButtonLink
                variant="primary"
                href={`/operator/grading/${nextSubmissionId}`}
              >
                제출물 {nextSubmissionId} 채점하기
              </ButtonLink>
            )}
            <ButtonLink href="/operator/grading">목록으로 가기</ButtonLink>
          </>
        ) : (
          <>
            <Button variant="primary" onClick={onSubmit}>
              채점 제출하기
            </Button>
            <Button onClick={onSave}>임시 저장</Button>
            <span role="status" className="text-caption ms-1">
              {saveStatus}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
