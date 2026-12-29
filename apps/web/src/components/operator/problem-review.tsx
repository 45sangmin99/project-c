'use client';

import {
  type AdminProblem,
  listReviewPlaces,
  REVIEW_ASK_LIMIT,
  type ReviewPlace,
} from '@project-c/contracts';
import { IconCircleCheck, IconRotate } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { TextArea } from '../ui/fields';
import { ActionRow, Note } from '../ui/layout';
import { Toast } from '../ui/toast';
import { useAdminAction } from './use-admin-action';
import { PublicationPanel } from '../author/publication-panel';

interface ProblemReviewProps {
  readonly problem: AdminProblem;
  readonly catalog?: boolean;
}

/** 항목마다 고칠 것을 적어 돌려보내거나, 적은 것이 없으면 승인한다. */
export function ProblemReview({
  problem,
  catalog = false,
}: ProblemReviewProps) {
  const { id, state, requestedAt, content, notes } = problem;
  const router = useRouter();
  const { isSending, toast, hideToast, send } = useAdminAction();
  /** 항목마다 적은 말. 칸을 열지 않은 항목은 없다. */
  const [asks, setAsks] = useState<ReadonlyMap<string, string>>(new Map());
  const [isConfirming, setIsConfirming] = useState(false);
  const isWaiting = state === 'waiting';
  const written = [...asks].filter(([, ask]) => ask.trim() !== '');

  function changeAsk(place: string, ask: string | null): void {
    const next = new Map(asks);
    if (ask === null) {
      next.delete(place);
    } else {
      next.set(place, ask);
    }
    setAsks(next);
  }

  async function approve(): Promise<void> {
    const isDone = await send({
      method: 'POST',
      path: `/problems/${id}/approve`,
      body: { requestedAt },
      doneText: '문제를 승인했어요.',
    });
    setIsConfirming(false);
    if (isDone) {
      if (catalog) router.refresh();
      else router.push('/operator/reviews');
    }
  }

  async function giveBack(): Promise<void> {
    const isDone = await send({
      method: 'POST',
      path: `/problems/${id}/return`,
      body: {
        requestedAt,
        notes: written.map(([place, ask]) => ({ place, ask })),
      },
      doneText: '문제를 돌려보냈어요.',
    });
    if (isDone) {
      router.push('/operator/reviews');
    }
  }

  return (
    <section aria-labelledby="content-title" className="mt-12">
      <h2 id="content-title" className="title-section">
        문제 내용
      </h2>
      <div className="mt-3.5">
        {isWaiting ? (
          <Note>
            {catalog
              ? '첨부 자료를 확인하고, 고칠 내용은 해당 항목 옆에 적어 주세요.'
              : '파일은 이름만 저장됩니다. 고칠 내용은 해당 항목 옆에 적어 주세요.'}
          </Note>
        ) : (
          <Note icon={state === 'approved' ? IconCircleCheck : IconRotate}>
            {state === 'approved'
              ? '승인한 문제입니다.'
              : '돌려보낸 문제입니다. 출제자가 고치고 있어 내용이 바뀔 수 있습니다.'}
          </Note>
        )}
      </div>
      {catalog && state === 'approved' && <PublicationPanel id={id} admin />}
      {catalog && (isWaiting || state === 'approved') && (
        <ul className="text-cell mt-4 space-y-1">
          {[...content.starterFiles, ...content.hiddenFiles].map((file) => (
            <li key={file.path} className="wrap-anywhere">
              {file.uploadId ? (
                <a
                  className="underline"
                  download
                  href={'/api/publications/' + id + '/files/' + file.uploadId}
                >
                  {file.path} 내려받기
                </a>
              ) : (
                file.path + ' · 재등록 필요'
              )}
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-5 border-b border-line">
        {listReviewPlaces(content).map((place) => (
          <PlaceRow
            key={place.place}
            place={place}
            ask={
              isWaiting
                ? (asks.get(place.place) ?? null)
                : (notes.find((note) => note.place === place.place)?.ask ??
                  null)
            }
            isReadOnly={!isWaiting}
            onChange={(ask) => changeAsk(place.place, ask)}
          />
        ))}
      </ul>
      {isWaiting && (
        <div className="mt-6 flex flex-wrap items-center justify-end gap-x-2.5 gap-y-3">
          <p className="text-cell me-auto max-md:w-full">
            {written.length > 0
              ? `${written.length}개 항목에 고칠 것을 적었습니다. 승인하려면 적은 것을 지워 주세요.`
              : '고칠 것을 적으면 돌려보낼 수 있습니다.'}
          </p>
          <Button
            size="large"
            disabled={written.length === 0 || isSending}
            onClick={() => void giveBack()}
          >
            돌려보내기
          </Button>
          <Button
            size="large"
            variant="primary"
            disabled={written.length > 0 || isSending}
            onClick={() => setIsConfirming(true)}
          >
            승인하기
          </Button>
        </div>
      )}
      <Dialog
        title="문제를 승인할까요?"
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
      >
        <p>
          승인하면 이 원고는 잠깁니다.{' '}
          {catalog
            ? '자료 검증을 마친 뒤에만 목록에 공개됩니다.'
            : '심사 결과를 기록합니다.'}
        </p>
        <ActionRow>
          <Button onClick={() => setIsConfirming(false)}>취소</Button>
          <Button
            variant="primary"
            disabled={isSending}
            onClick={() => void approve()}
          >
            승인하기
          </Button>
        </ActionRow>
      </Dialog>
      <Toast message={toast} onHide={hideToast} />
    </section>
  );
}

interface PlaceRowProps {
  readonly place: ReviewPlace;
  /** 적은 말. 칸을 열지 않았으면 null이다. */
  readonly ask: string | null;
  readonly isReadOnly: boolean;
  /** 칸을 닫으면 null을 넘긴다. */
  readonly onChange: (ask: string | null) => void;
}

function PlaceRow({
  place: { label, text },
  ask,
  isReadOnly,
  onChange,
}: PlaceRowProps) {
  return (
    <li className="grid grid-cols-[140px_minmax(0,1fr)_minmax(0,1fr)] gap-x-6 gap-y-2.5 border-t border-line py-4 max-lg:grid-cols-1">
      <h3 className="label-field">{label}</h3>
      <p className="leading-[1.65] whitespace-pre-line text-ink">{text}</p>
      <div>
        {isReadOnly && ask !== null && (
          <p className="text-cell leading-[1.65] whitespace-pre-line">
            <strong className="font-semibold">고쳐 달라고 한 것: </strong>
            {ask}
          </p>
        )}
        {!isReadOnly && ask === null && (
          <Button
            size="small"
            onClick={() => onChange('')}
            aria-label={`${label}에 고칠 것 적기`}
          >
            고칠 것 적기
          </Button>
        )}
        {!isReadOnly && ask !== null && (
          <div className="grid justify-items-start gap-2">
            <TextArea
              autoFocus
              rows={3}
              value={ask}
              onChange={(event) => onChange(event.target.value)}
              maxLength={REVIEW_ASK_LIMIT}
              aria-label={`${label}에서 고칠 것`}
              placeholder="무엇을 왜 고쳐야 하는지 적어 주세요"
            />
            <Button size="small" onClick={() => onChange(null)}>
              지우기
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
