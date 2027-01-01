'use client';

import { IconClock, IconPlus } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';
import { sendJson } from '@/lib/send-json';
import { Button, ButtonLink } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { ActionRow, EmptyState } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import {
  getTitle,
  type ApprovedProblem,
  type AuthoredProblem,
  type WaitingProblem,
} from './authored-problem';
import { DraftCard } from './draft-card';
import { ReturnedCard } from './returned-card';

interface MyProblemsProps {
  readonly initialProblems: readonly AuthoredProblem[];
}

export function MyProblems({ initialProblems }: MyProblemsProps) {
  const [problems, setProblems] = useState(initialProblems);
  /** 지울지 확인하고 있는 문제. 없으면 창을 닫는다. */
  const [target, setTarget] = useState<AuthoredProblem | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const returned = problems.filter((problem) => problem.state === 'returned');
  const drafts = problems.filter((problem) => problem.state === 'draft');
  const waiting = problems.filter((problem) => problem.state === 'waiting');
  const approved = problems.filter((problem) => problem.state === 'approved');
  const todoCount = returned.length + drafts.length;

  async function deleteTarget(): Promise<void> {
    if (!target) {
      return;
    }
    const response = await sendJson(
      'DELETE',
      `/authored-problems/${target.id}`,
    );
    setTarget(null);
    // 다른 탭에서 이미 지웠으면 404다. 지운 것과 같다.
    if (response?.ok || response?.status === 404) {
      setProblems(problems.filter((problem) => problem !== target));
      setToast({ text: '문제를 삭제했어요.', tone: 'success' });
    } else {
      setToast({
        text: '삭제하지 못했어요. 새로고침해서 상태를 확인해 주세요.',
        tone: 'info',
      });
    }
  }

  return (
    <>
      <div className="container flex flex-wrap items-center justify-between gap-x-8 gap-y-5 pt-10 pb-5 max-md:pt-8 max-md:pb-2">
        <div>
          <h1 className="sphinx-title">문제 출제</h1>
          <p className="sphinx-lede">
            {todoCount > 0
              ? `문제 ${todoCount}개를 수정하면 공개를 신청할 수 있어요.`
              : '지금은 수정할 문제가 없어요.'}
          </p>
        </div>
        <ButtonLink href="/author/new" variant="primary" size="large">
          <Icon icon={IconPlus} size={17} />새 문제 만들기
        </ButtonLink>
      </div>
      {todoCount > 0 && (
        <section aria-labelledby="todo-title" className="pt-4 pb-6">
          <div className="container">
            <h2 id="todo-title" className="title-list mb-4 max-md:title-dialog">
              수정할 문제{' '}
              <span className="ms-1 inline-flex min-w-7 justify-center rounded-round bg-(--accent-soft) px-2 py-0.5 align-middle text-[0.9375rem] text-(--accent-ink) tabular-nums">
                {todoCount}
              </span>
            </h2>
            <div className="grid gap-3.5">
              {returned.map((problem) => (
                <ReturnedCard
                  key={problem.id}
                  problem={problem}
                  onDelete={() => setTarget(problem)}
                />
              ))}
              {drafts.map((problem) => (
                <DraftCard
                  key={problem.id}
                  problem={problem}
                  onDelete={() => setTarget(problem)}
                />
              ))}
            </div>
          </div>
        </section>
      )}
      {waiting.length > 0 && <WaitingList problems={waiting} />}
      {approved.length > 0 && <ApprovedList problems={approved} />}
      {problems.length === 0 && (
        <div className="container mt-5 mb-10">
          <div className="rounded-panel border border-line bg-(--paper) shadow-(--panel-shadow)">
            <EmptyState
              title="아직 만든 문제가 없어요"
              description="새 문제를 만들면 작성부터 승인까지의 상태를 여기에서 볼 수 있습니다."
            />
          </div>
        </div>
      )}
      <Dialog
        title="문제를 삭제할까요?"
        isOpen={target !== null}
        onClose={() => setTarget(null)}
      >
        <p>
          “{target && getTitle(target)}”의 의뢰, 숨긴 조건, 파일, 확인 결과를
          모두 지웁니다. 삭제한 문제는 되돌릴 수 없습니다.
        </p>
        <ActionRow>
          <Button onClick={() => setTarget(null)}>취소</Button>
          <Button variant="danger" onClick={() => void deleteTarget()}>
            삭제하기
          </Button>
        </ActionRow>
      </Dialog>
      <Toast message={toast} onHide={() => setToast(null)} />
    </>
  );
}

interface WaitingListProps {
  readonly problems: readonly WaitingProblem[];
}

function WaitingList({ problems }: WaitingListProps) {
  return (
    <section
      aria-labelledby="waiting-title"
      className="container grid grid-cols-[minmax(260px,0.75fr)_minmax(0,1.25fr)] items-start gap-x-12 gap-y-4 py-8 max-lg:grid-cols-1"
    >
      <h2 id="waiting-title" className="title-dialog flex items-center gap-2">
        <Icon icon={IconClock} className="text-(--accent-ink)" />
        승인 대기
      </h2>
      <ul className="grid gap-5">
        {problems.map(({ id, content, requestedAt }) => (
          <li
            key={id}
            className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1.5"
          >
            <div>
              <h3 className="text-base font-semibold">{content.title}</h3>
              <p className="text-cell mt-0.5 leading-[1.65]">
                {requestedAt}에 공개를 신청했습니다. 지금 할 일은 없습니다.
              </p>
            </div>
            <Link
              href={`/author/${id}`}
              aria-label={`${content.title} 내용 보기`}
              className="text-cell font-medium text-blue-hover underline underline-offset-3"
            >
              내용 보기
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ApprovedListProps {
  readonly problems: readonly ApprovedProblem[];
}

function ApprovedList({ problems }: ApprovedListProps) {
  return (
    <section aria-labelledby="approved-title" className="container pt-5 pb-16">
      <h2 id="approved-title" className="title-list max-md:title-dialog">
        승인된 문제
      </h2>
      <p className="text-cell mt-1 mb-5 leading-[1.65]">
        자료 검증이 끝난 문제는 내용 보기에서 공개 상태를 확인하고 수정 초안을
        만들 수 있어요.
      </p>
      <ul>
        {problems.map(({ id, content, approvedAt }) => (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-divider py-5"
          >
            <div>
              <h3 className="title-sub">{content.title}</h3>
              <p className="text-cell mt-0.5">{approvedAt}에 승인됐습니다.</p>
            </div>
            <ButtonLink
              href={`/author/${id}`}
              size="small"
              aria-label={`${content.title} 내용 보기`}
            >
              내용 보기
            </ButtonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
