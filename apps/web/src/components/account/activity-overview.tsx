'use client';

import { IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { GrowthChart } from '../report/growth-chart';
import type { PastAttempt } from '../report/growth-history';
import { Button, ButtonLink } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { ActionRow, EmptyState } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import type { PracticeAttempt } from './attempt';
import { AttemptTable } from './attempt-table';
import { PausedAttempt } from './paused-attempt';

function toPastAttempts(
  attempts: readonly PracticeAttempt[],
): readonly PastAttempt[] {
  return attempts.flatMap(({ id, title, date, result }) =>
    result ? [{ id, title, date, ...result }] : [],
  );
}

interface ActivityOverviewProps {
  /** 최근 연습이 맨 앞에 온다. */
  readonly initialAttempts: readonly PracticeAttempt[];
}

export function ActivityOverview({ initialAttempts }: ActivityOverviewProps) {
  const [attempts, setAttempts] = useState(initialAttempts);
  /** 지울지 확인하고 있는 연습. 비어 있으면 창을 닫는다. */
  const [targets, setTargets] = useState<readonly PracticeAttempt[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [latest, ...olderAttempts] = toPastAttempts(attempts);
  const previous = olderAttempts.find(
    ({ rubricVersion }) => rubricVersion === latest?.rubricVersion,
  );
  const outdated = olderAttempts.find(
    ({ rubricVersion }) => rubricVersion !== latest?.rubricVersion,
  );

  // 기록 삭제 API가 생기면 여기서 부른다. 지금은 새로고침하면 예시 기록이 돌아온다.
  function deleteTargets(): void {
    setAttempts(attempts.filter((attempt) => !targets.includes(attempt)));
    setTargets([]);
    setToast({ text: '연습 기록을 삭제했어요.', tone: 'success' });
  }

  return (
    <>
      {attempts.length === 0 ? (
        <EmptyState
          title="아직 연습 기록이 없어요"
          description="문제를 풀면 걸린 시간과 역량의 변화를 여기에서 볼 수 있습니다."
          action={<ButtonLink href="/problems">문제 보러 가기</ButtonLink>}
        />
      ) : (
        <>
          <div className="mt-8 grid gap-4 max-md:mt-6">
            {attempts
              .filter(({ state }) => state === 'paused')
              .map((attempt) => (
                <PausedAttempt key={attempt.id} attempt={attempt} />
              ))}
          </div>
          {latest && (
            <div className="mt-12 max-md:mt-9">
              <GrowthChart
                latest={latest}
                previous={previous ?? null}
                outdated={outdated ?? null}
              />
            </div>
          )}
          <section
            className="mt-12 max-md:mt-9"
            aria-labelledby="attempts-title"
          >
            <div className="mb-[18px] flex flex-wrap items-baseline justify-between gap-x-[18px] gap-y-1">
              <h2
                id="attempts-title"
                className="title-page max-md:title-dialog"
              >
                응시 기록
              </h2>
              <p className="text-caption text-muted">
                나만 볼 수 있는 기록이에요
              </p>
            </div>
            <AttemptTable
              attempts={attempts}
              onDelete={(attempt) => setTargets([attempt])}
            />
          </section>
          <section
            aria-labelledby="delete-title"
            className="mt-12 flex items-center justify-between gap-x-10 gap-y-4 rounded-panel bg-soft px-[26px] py-[22px] max-lg:flex-col max-lg:items-start"
          >
            <div>
              <h2 id="delete-title" className="title-sub">
                내 연습 기록 삭제
              </h2>
              <p className="text-chat mt-1">
                연습 {attempts.length}개의 파일, 고객 대화, 행동 기록, 리포트를
                모두 지웁니다. 삭제한 기록은 되돌릴 수 없고 위의 변화 그림에서도
                빠집니다. 하나만 지우려면 목록에서 고르세요.
              </p>
            </div>
            <Button onClick={() => setTargets(attempts)}>
              <Icon icon={IconTrash} size={17} className="text-red" />
              모든 연습 기록 삭제
            </Button>
          </section>
        </>
      )}
      <Dialog
        title="연습 기록을 삭제할까요?"
        isOpen={targets.length > 0}
        onClose={() => setTargets([])}
      >
        <p>
          {targets.length === 1
            ? `“${targets[0].title}”의`
            : `연습 ${targets.length}개의`}{' '}
          파일, 고객 대화, 행동 기록, 리포트를 지웁니다. 삭제한 기록은 되돌릴 수
          없습니다.
        </p>
        <ActionRow>
          <Button onClick={() => setTargets([])}>취소</Button>
          <Button variant="danger" onClick={deleteTargets}>
            삭제하기
          </Button>
        </ActionRow>
      </Dialog>
      <Toast message={toast} onHide={() => setToast(null)} />
    </>
  );
}
