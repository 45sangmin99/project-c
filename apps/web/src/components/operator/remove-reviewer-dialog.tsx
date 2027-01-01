'use client';

import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { ActionRow } from '../ui/layout';

export interface ReviewerTarget {
  readonly userId: string;
  readonly userName: string;
  readonly organizationId: string;
  readonly organizationName: string;
}

interface RemoveReviewerDialogProps {
  /** 뺄지 확인하고 있는 담당자. 없으면 창을 닫는다. */
  readonly target: ReviewerTarget | null;
  readonly isSending: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (target: ReviewerTarget) => void;
}

export function RemoveReviewerDialog({
  target,
  isSending,
  onClose,
  onConfirm,
}: RemoveReviewerDialogProps) {
  return (
    <Dialog
      title="담당자에서 뺄까요?"
      isOpen={target !== null}
      onClose={onClose}
    >
      <p>
        {target?.userName} 님은 {target?.organizationName}의 시험과 지원자를 더
        이상 볼 수 없습니다. 이미 열어 둔 응시 현황판은 최대 30분 뒤에 끊깁니다.
      </p>
      <ActionRow>
        <Button onClick={onClose}>취소</Button>
        <Button
          variant="danger"
          disabled={isSending}
          onClick={() => target && onConfirm(target)}
        >
          담당자에서 빼기
        </Button>
      </ActionRow>
    </Dialog>
  );
}

export function getReviewerPath({
  organizationId,
  userId,
}: Pick<ReviewerTarget, 'organizationId' | 'userId'>): string {
  return `/organizations/${organizationId}/reviewers/${userId}`;
}
