'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Fold } from '../ui/fold';
import { ActionRow } from '../ui/layout';

interface ConsentWithdrawalProps {
  readonly inviteToken: string;
  readonly company: string;
  readonly isInProgress: boolean;
}

/** 지원자가 동의를 철회하고 이 시험의 기록을 모두 지운다. */
export function ConsentWithdrawal({
  inviteToken,
  company,
  isInProgress,
}: ConsentWithdrawalProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function withdraw(): Promise<void> {
    setIsSending(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/invites/${encodeURIComponent(inviteToken)}/withdraw`,
        { method: 'POST' },
      );
      if (!response.ok) {
        throw new Error(`동의 철회 실패: ${response.status}`);
      }
      setIsOpen(false);
      router.refresh();
    } catch (error) {
      reportError(error);
      setMessage('철회하지 못했습니다. 로그인과 네트워크를 확인해 주세요.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="mt-13 border-t border-line-row">
      <Fold title="동의 철회와 기록 삭제">
        <p className="mb-4">
          이 시험의 기록을 모두 지웁니다. 철회하면 평가를 받을 수 없습니다.
        </p>
        <Button variant="danger" onClick={() => setIsOpen(true)}>
          동의 철회하고 기록 삭제
        </Button>
      </Fold>
      <Dialog
        title="동의를 철회하고 기록을 지울까요?"
        isOpen={isOpen}
        canClose={!isSending}
        onClose={() => setIsOpen(false)}
      >
        <p>
          <strong className="font-[670] text-ink">되돌릴 수 없습니다.</strong>{' '}
          {isInProgress && '지금 치르는 시험은 바로 끝납니다. '}풀이와 AI와 나눈
          대화, 평가 결과, 영상과 사진을 모두 지우고 이 링크로 다시 응시할 수
          없습니다. {company}에는 동의를 철회했다고 표시합니다. 기업이 채용
          관리에 따로 적은 이름과 이메일, 메모는 남습니다.
        </p>
        <p role="alert" className="text-chat mt-3 text-red empty:hidden">
          {message}
        </p>
        <ActionRow>
          <Button disabled={isSending} onClick={() => setIsOpen(false)}>
            취소
          </Button>
          <Button
            variant="danger"
            disabled={isSending}
            onClick={() => {
              withdraw().catch(reportError);
            }}
          >
            {isSending ? '지우는 중' : '철회하고 삭제'}
          </Button>
        </ActionRow>
      </Dialog>
    </div>
  );
}
