'use client';

import { IconClock, IconPlus } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button, ButtonLink } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { ActionRow, EmptyState } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import type {
  AuthoredProblem,
  PublishedProblem,
  WaitingProblem,
} from './authored-problem';
import { DraftCard } from './draft-card';
import { PublishedResult } from './published-result';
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
  const published = problems.filter((problem) => problem.state === 'published');
  const todoCount = returned.length + drafts.length;

  // 문제 삭제 API가 생기면 여기서 부른다. 지금은 새로고침하면 예시 문제가 돌아온다.
  function deleteTarget(): void {
    setProblems(problems.filter((problem) => problem !== target));
    setTarget(null);
    setToast({ text: '문제를 삭제했어요.', tone: 'success' });
  }

  return (
    <>
      <div className="container flex flex-wrap items-center justify-between gap-x-8 gap-y-5 pt-12 pb-8 max-md:pt-8 max-md:pb-6">
        <div>
          <h1 className="sphinx-title">
            <span className="home-highlight">문제 출제</span>
          </h1>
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
              <span className="ms-1 text-[1rem] text-blue-hover">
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
      {published.length > 0 && <PublishedList problems={published} />}
      {problems.length === 0 && (
        <EmptyState
          title="아직 만든 문제가 없어요"
          description="새 문제를 만들면 작성부터 공개까지의 상태를 여기에서 볼 수 있습니다."
        />
      )}
      <Dialog
        title="문제를 삭제할까요?"
        isOpen={target !== null}
        onClose={() => setTarget(null)}
      >
        <p>
          “{target?.content.title}”의 의뢰, 숨긴 조건, 파일, 확인 결과를 모두
          지웁니다. 삭제한 문제는 되돌릴 수 없습니다.
        </p>
        <ActionRow>
          <Button onClick={() => setTarget(null)}>취소</Button>
          <Button variant="danger" onClick={deleteTarget}>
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
        <Icon icon={IconClock} className="text-muted" />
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

interface PublishedListProps {
  readonly problems: readonly PublishedProblem[];
}

function PublishedList({ problems }: PublishedListProps) {
  return (
    <section aria-labelledby="published-title" className="container pt-5 pb-16">
      <h2 id="published-title" className="title-list max-md:title-dialog">
        공개한 문제
      </h2>
      <p className="text-cell mt-1 mb-5 leading-[1.65]">
        고치면 새 버전이 됩니다. 이전 응시는 그때 푼 버전에 그대로 연결됩니다.
      </p>
      {problems.map((problem) => (
        <PublishedResult key={problem.id} problem={problem} />
      ))}
    </section>
  );
}
