'use client';

import {
  WORKSPACE_LOGIN_MS,
  type WorkspacePreparing,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { IconCheck } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { joinClassNames } from '../../../lib/class-names';
import { Icon } from '../../ui/icon';

const USUAL_SECONDS = 25;
const SLOW_SECONDS = 45;

const STEPS: readonly {
  readonly stage: WorkspacePreparing['stage'];
  readonly todo: string;
  readonly doing: string;
  readonly done: string;
}[] = [
  {
    stage: 'placing',
    todo: '자리 찾기',
    doing: '실행할 자리를 찾고 있어요',
    done: '자리를 잡았어요',
  },
  {
    stage: 'downloading',
    todo: '도구 내려받기',
    doing: '도구를 내려받고 있어요',
    done: '도구를 내려받았어요',
  },
  {
    stage: 'connecting',
    todo: '작업 공간 연결',
    doing: '작업 공간에 연결하고 있어요',
    done: '연결했어요',
  },
];

interface PreparingWorkspaceProps {
  readonly attempt: Pick<
    WorkspaceStatus,
    'preparing' | 'deadlineAt' | 'pausedAt'
  >;
  /** 서버 시각에서 이 컴퓨터의 시각을 뺀 값 */
  readonly offset: number;
}

/** 가상 환경이 켜지기를 기다리는 동안 실제 단계와, 열리면 바로 할 로그인을 보여 준다. */
export function PreparingWorkspace({
  attempt,
  offset,
}: PreparingWorkspaceProps) {
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(openedAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { preparing, deadlineAt, pausedAt } = attempt;
  const since = preparing ? Date.parse(preparing.since) - offset : openedAt;
  return (
    <PreparingSteps
      stage={preparing?.stage ?? 'placing'}
      seconds={Math.max(0, Math.floor((now - since) / 1000))}
      isResuming={deadlineAt !== null}
      isTimeRunning={deadlineAt !== null && pausedAt === null}
    />
  );
}

interface PreparingStepsProps {
  readonly stage: WorkspacePreparing['stage'];
  /** 준비하기 시작한 뒤로 지난 시간 */
  readonly seconds: number;
  /** 풀던 응시를 다시 여는지 */
  readonly isResuming: boolean;
  readonly isTimeRunning: boolean;
}

export function PreparingSteps({
  stage,
  seconds,
  isResuming,
  isTimeRunning,
}: PreparingStepsProps) {
  const currentIndex = STEPS.findIndex((step) => step.stage === stage);
  const isSlow = seconds >= SLOW_SECONDS;
  return (
    <>
      <p>
        {isSlow
          ? '평소보다 오래 걸리고 있어요.'
          : `보통 ${USUAL_SECONDS}초쯤 걸려요.`}{' '}
        {isTimeRunning
          ? '풀이 시간은 계속 흐르고 있어요.'
          : '풀이 시간은 흐르지 않아요.'}
        {isSlow &&
          !isResuming &&
          ' 3분이 지나도 열리지 않으면 이 응시를 취소하니 다시 시작해 주세요.'}
      </p>
      <ol className="text-cell grid gap-2.5">
        {STEPS.map((step, index) => {
          const isDone = index < currentIndex;
          const isCurrent = index === currentIndex;
          return (
            <li
              key={step.stage}
              aria-current={isCurrent ? 'step' : undefined}
              className={joinClassNames(
                'flex items-center gap-3',
                isCurrent && 'font-semibold text-ink',
                !isDone && !isCurrent && 'text-muted',
              )}
            >
              <span
                aria-hidden="true"
                className={joinClassNames(
                  'grid size-5 shrink-0 place-items-center rounded-full',
                  isDone && 'bg-(--done-bg) text-pass-ink',
                  isCurrent &&
                    'border-2 border-divider border-t-blue motion-safe:animate-spin',
                  !isDone && !isCurrent && 'border border-divider',
                )}
              >
                {isDone && <Icon icon={IconCheck} size={13} />}
              </span>
              {isDone ? step.done : isCurrent ? step.doing : step.todo}
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="ms-auto font-normal text-muted tabular-nums"
                >
                  시작한 지 {seconds}초
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {/* 매초 바뀌는 숫자는 빼고 단계가 바뀔 때만 화면 읽기 프로그램에 알린다. */}
      <p role="status" className="sr-only">
        {STEPS[currentIndex].doing}
      </p>
      <section className="border-t border-divider pt-4">
        <h2 className="title-sub">
          열리면 {WORKSPACE_LOGIN_MS / 60_000}분 안에{' '}
          {isResuming ? '다시 로그인해 주세요' : '로그인해 주세요'}
        </h2>
        <ol className="text-cell mt-2 grid list-decimal gap-1 ps-5">
          <li>‘로그인 시작’을 누르고 개인 Google 계정으로 로그인합니다.</li>
          <li>Google에서 받은 코드를 로그인 터미널에 붙여 넣습니다.</li>
        </ol>
      </section>
    </>
  );
}
