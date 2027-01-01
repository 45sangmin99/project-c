'use client';

import {
  type AdminMemberDetail,
  SUSPENSION_REASON_LIMIT,
} from '@project-c/contracts';
import { useState } from 'react';
import { formatKoreanTime } from '@/lib/korean-time';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, FormLayout, TextArea } from '../ui/fields';
import { ActionRow } from '../ui/layout';
import { Toast } from '../ui/toast';
import { useAdminAction } from './use-admin-action';

interface MemberSuspensionProps {
  readonly member: AdminMemberDetail;
}

export function MemberSuspension({ member }: MemberSuspensionProps) {
  const { id, name, isAdmin, suspension } = member;
  const { isSending, toast, hideToast, send } = useAdminAction();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const path = `/members/${id}/suspension`;

  async function suspend(): Promise<void> {
    const isDone = await send({
      method: 'PUT',
      path,
      body: { reason },
      doneText: `${name} 님의 이용을 정지했어요.`,
    });
    if (isDone) {
      setReason('');
    }
    setIsOpen(false);
  }

  async function restore(): Promise<void> {
    await send({
      method: 'DELETE',
      path,
      doneText: `${name} 님의 정지를 풀었어요.`,
    });
    setIsOpen(false);
  }

  return (
    <section aria-labelledby="member-suspension">
      <h2 id="member-suspension" className="title-section mb-3">
        이용 정지
      </h2>
      {suspension ? (
        <div className="rounded-panel border border-red px-5 py-4">
          <p className="leading-[1.65] text-ink">
            {describePeriod(suspension)}
          </p>
          <p className="mt-1.5 leading-[1.65] whitespace-pre-line">
            이유: {suspension.reason}
          </p>
          <Button className="mt-4" onClick={() => setIsOpen(true)}>
            정지 풀기
          </Button>
        </div>
      ) : isAdmin ? (
        <p className="leading-[1.65]">
          관리자는 정지할 수 없습니다. 먼저 관리자에서 빼야 합니다.
        </p>
      ) : (
        <>
          <p className="mb-4 leading-[1.65]">
            정지하면 로그인할 수 없습니다. 기록은 지우지 않습니다.
          </p>
          <Button variant="danger" onClick={() => setIsOpen(true)}>
            이용 정지
          </Button>
        </>
      )}
      <Dialog
        title={suspension ? '정지를 풀까요?' : '이용을 정지할까요?'}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      >
        {suspension ? (
          <>
            <p>{name} 님이 다시 로그인해 이용할 수 있습니다.</p>
            <ActionRow>
              <Button onClick={() => setIsOpen(false)}>취소</Button>
              <Button
                variant="primary"
                disabled={isSending}
                onClick={() => void restore()}
              >
                정지 풀기
              </Button>
            </ActionRow>
          </>
        ) : (
          <FormLayout
            onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim() !== '' && !isSending) {
                void suspend();
              }
            }}
          >
            <p className="leading-[1.65]">
              {name} 님은 15분 안에 로그아웃되고 다시 로그인할 수 없습니다. 기업
              시험에 응시하고 있으면 그 시험이 끝난 뒤에 정지됩니다.
            </p>
            <Field label="이유">
              <TextArea
                required
                rows={3}
                value={reason}
                maxLength={SUSPENSION_REASON_LIMIT}
                placeholder="관리자만 볼 수 있습니다"
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <ActionRow>
              <Button onClick={() => setIsOpen(false)}>취소</Button>
              <Button
                type="submit"
                variant="danger"
                disabled={isSending || reason.trim() === ''}
              >
                정지하기
              </Button>
            </ActionRow>
          </FormLayout>
        )}
      </Dialog>
      <Toast message={toast} onHide={hideToast} />
    </section>
  );
}

function describePeriod({
  suspendedAt,
  effectiveAt,
}: NonNullable<AdminMemberDetail['suspension']>): string {
  // ISO 8601의 UTC 시각은 글자 순서가 시간 순서와 같다.
  return effectiveAt > suspendedAt
    ? `${formatKoreanTime(suspendedAt)}에 정지했습니다. 진행 중인 시험이 있어 ${formatKoreanTime(effectiveAt)}부터 로그인할 수 없습니다.`
    : `${formatKoreanTime(suspendedAt)}에 정지했습니다.`;
}
