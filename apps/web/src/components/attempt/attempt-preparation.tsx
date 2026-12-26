'use client';

import {
  IconCheck,
  IconCpu,
  IconFilePlus,
  IconLock,
  IconMessages,
} from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { ProblemDetails } from '../problems/problem';
import { Button, ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink } from '../ui/layout';
import { sessionKey } from '../solver/sandbox';
import { ConsentPanel } from './consent-panel';
import { TOOL_NAMES, ToolPicker, type AgentTool } from './tool-picker';
import { ToolSignIn } from './tool-sign-in';

const SAMPLE_WORKSPACE_DELAY_MS = 1200;

const RECORDED = [
  { icon: IconMessages, text: '고객과 나눈 대화' },
  { icon: IconCpu, text: 'AI 도구에 보낸 지시와 답변, 도구가 실행한 명령' },
  { icon: IconFilePlus, text: '파일을 만들고 고친 내용' },
];

interface AttemptPreparationProps {
  readonly problem: ProblemDetails;
  /** 기업의 초대로 들어왔을 때만 넣는다. 초대 화면에서 이미 기록에 동의했다. */
  readonly invite?: { readonly href: string; readonly examName: string };
}

/** 동의, 도구 선택, 작업 공간, 도구 로그인을 차례로 마쳐야 시작할 수 있다. */
export function AttemptPreparation({
  problem,
  invite,
}: AttemptPreparationProps) {
  const router = useRouter();
  const [hasConsented, setHasConsented] = useState(invite !== undefined);
  const [tool, setTool] = useState<AgentTool | null>(null);
  const [isWorkspaceReady, setIsWorkspaceReady] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const problemHref = `/problems/${problem.id}`;
  const paths = problem.materials.map(({ path }) => path).join(', ');

  const [remote, setRemote] = useState<boolean | null>(null);
  useEffect(() => setRemote(Boolean(sessionKey())), []);
  // 데모에서만 준비 과정을 시연한다.
  useEffect(() => {
    if (!hasConsented || remote !== false) {
      return;
    }
    const timer = setTimeout(
      () => setIsWorkspaceReady(true),
      SAMPLE_WORKSPACE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [hasConsented, remote]);

  function selectTool(nextTool: AgentTool): void {
    setTool(nextTool);
    setIsSignedIn(false);
  }

  if (remote === null) return null;
  if (remote)
    return (
      <main className="container max-w-2xl py-12">
        <BackLink href={problemHref}>{problem.title}</BackLink>
        <h1 className="title-page my-6">개인 작업 공간에서 응시하기</h1>
        <p className="mb-5">
          VS Code가 준비되면 {problem.timeLimitMinutes}분의 풀이 시간이
          시작됩니다. Codex는 작업 공간의 터미널에서 로그인하세요.
        </p>
        <ButtonLink
          variant="primary"
          href={
            problemHref + '/solve?tool=codex' + (invite ? '&mode=exam' : '')
          }
        >
          응시 시작
        </ButtonLink>
      </main>
    );

  const doneFlags = [hasConsented, tool !== null, isWorkspaceReady, isSignedIn];
  const isReady = doneFlags.every(Boolean);
  const currentStep = isReady ? doneFlags.length : doneFlags.indexOf(false);

  function getState(step: number): StepState {
    if (doneFlags[step]) {
      return 'done';
    }
    return step === currentStep ? 'current' : 'waiting';
  }

  return (
    <main className="grid grid-cols-[minmax(0,calc(50%+220px))_minmax(0,1fr)] max-lg:grid-cols-1">
      <div className="ms-auto w-full max-w-[860px] ps-10 pe-16 pt-[34px] pb-14 max-lg:max-w-none max-lg:px-[22px] max-lg:pt-8 max-lg:pb-9 max-md:px-[18px]">
        <BackLink href={invite?.href ?? problemHref}>
          {invite?.examName ?? problem.title}
        </BackLink>
        <h1 className="title-page mt-3.5">응시 준비</h1>
        <p className="mt-[5px] mb-5">
          준비가 끝나면 시작하기를 누릅니다. 제한 시간은 아직 흐르지 않습니다.
        </p>
        <ol className="divide-y divide-line border-t border-ink">
          <Step number={1} title="기록 안내" state={getState(0)}>
            {hasConsented ? (
              <StepNote>응시 기록에 동의했어요.</StepNote>
            ) : (
              <div className="mt-4">
                <ConsentPanel
                  action={() => setHasConsented(true)}
                  onCancel={() => router.push(problemHref)}
                />
              </div>
            )}
          </Step>
          <Step number={2} title="AI 도구" state={getState(1)}>
            {hasConsented ? (
              <div className="mt-3">
                <ToolPicker value={tool} onChange={selectTool} />
              </div>
            ) : (
              <StepNote>Claude Code와 Codex 중 하나를 고릅니다.</StepNote>
            )}
          </Step>
          <Step number={3} title="작업 공간" state={getState(2)}>
            <StepNote>
              <span role="status">
                {describeWorkspace(hasConsented, isWorkspaceReady, paths)}
              </span>
            </StepNote>
          </Step>
          <Step
            number={4}
            title={tool ? `${TOOL_NAMES[tool]}에 로그인` : 'AI 도구에 로그인'}
            state={getState(3)}
          >
            {tool && getState(3) === 'current' ? (
              <ToolSignIn
                key={tool}
                tool={tool}
                onSignIn={() => setIsSignedIn(true)}
              />
            ) : (
              <StepNote>
                {isSignedIn
                  ? '본인 계정으로 로그인했어요.'
                  : '본인 계정으로 로그인합니다.'}
              </StepNote>
            )}
          </Step>
          <Step
            number={5}
            title="응시 시작"
            state={getState(4)}
            action={
              isReady && tool ? (
                <ButtonLink
                  href={`${problemHref}/solve?tool=${tool}${invite ? '&mode=exam' : ''}`}
                  variant="primary"
                >
                  시작하기
                </ButtonLink>
              ) : (
                <Button disabled>시작하기</Button>
              )
            }
          >
            <StepNote>
              {isReady
                ? `시작하기를 누르면 ${problem.timeLimitMinutes}분이 흐르기 시작합니다.`
                : '로그인하면 시작할 수 있습니다.'}
            </StepNote>
          </Step>
        </ol>
      </div>
      <aside
        aria-label="시간과 기록 안내"
        className="border-s border-line bg-soft ps-14 pe-10 pt-[46px] pb-14 max-lg:border-s-0 max-lg:border-t max-lg:px-[22px] max-lg:py-8 max-md:px-[18px]"
      >
        <div className="max-w-[323px] divide-y divide-divider *:py-7 *:first:pt-0 max-lg:max-w-none">
          <section>
            <h2 className="title-sub">제한 시간</h2>
            <p className="mt-1 text-[3.75rem] leading-[1.15] font-[740] tracking-[-0.045em] text-ink tabular-nums">
              {problem.timeLimitMinutes}:00
            </p>
            <p className="mt-2 leading-[1.7]">
              <strong className="font-semibold text-ink">
                아직 흐르지 않습니다.
              </strong>{' '}
              준비와 로그인에 걸린 시간은 빼고, 시작하기를 누른 때부터 잽니다.
            </p>
          </section>
          {/* 동의하기 전에는 같은 내용이 기록 안내에 있다. */}
          {hasConsented && (
            <>
              <section>
                <h2 className="title-sub">기록하는 것</h2>
                <ul className="text-cell mt-3 grid gap-2.5">
                  {RECORDED.map(({ icon, text }) => (
                    <li key={text} className="flex gap-[11px]">
                      <Icon icon={icon} className="mt-0.5" />
                      {text}
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h2 className="title-sub">저장하지 않는 것</h2>
                <p className="text-cell mt-3 flex gap-[11px]">
                  <Icon icon={IconLock} className="mt-0.5" />
                  AI 도구의 로그인 정보. 작업 공간의 메모리에만 두고 디스크나
                  서버에 남기지 않습니다.
                </p>
              </section>
            </>
          )}
          <section>
            <h2 className="title-sub">확인할 수 없는 것</h2>
            <p className="text-chat mt-2">
              다른 기기에서 AI를 쓴 것은 확인할 수 없습니다. 리포트에도 그렇게
              적습니다.
            </p>
          </section>
        </div>
      </aside>
    </main>
  );
}

function describeWorkspace(
  hasConsented: boolean,
  isWorkspaceReady: boolean,
  paths: string,
): string {
  if (!hasConsented) {
    return '동의하면 작업 공간을 준비합니다.';
  }
  return isWorkspaceReady
    ? `작업 공간을 준비하고 받은 자료(${paths})를 넣어 두었어요.`
    : '작업 공간을 준비하고 있어요.';
}

type StepState = 'done' | 'current' | 'waiting';

interface StepProps {
  readonly number: number;
  readonly title: string;
  readonly state: StepState;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

/** 지금 할 단계만 크게 펼친다. */
function Step({ number, title, state, action, children }: StepProps) {
  const isCurrent = state === 'current';
  const hasAside = state === 'done' || action !== undefined;
  return (
    <li
      aria-current={isCurrent ? 'step' : undefined}
      className={joinClassNames(
        'grid grid-cols-[28px_minmax(0,1fr)_auto] gap-x-[18px] max-md:gap-x-[13px]',
        isCurrent ? 'pt-[30px] pb-[34px]' : 'py-[19px]',
      )}
    >
      <span
        aria-hidden="true"
        className={joinClassNames(
          'grid size-7 place-items-center rounded-control text-[0.875rem] font-bold',
          state === 'done' && 'bg-(--done-bg) text-pass-ink',
          isCurrent && 'bg-blue-hover text-on-fill',
          state === 'waiting' && 'bg-soft',
        )}
      >
        {state === 'done' ? <Icon icon={IconCheck} size={16} /> : number}
      </span>
      <div className={joinClassNames('min-w-0', !hasAside && 'col-span-2')}>
        <h2 className={isCurrent ? 'title-list' : 'title-sub'}>{title}</h2>
        {children}
      </div>
      {state === 'done' ? (
        <span className="text-cell font-medium text-pass-ink">완료</span>
      ) : (
        action
      )}
    </li>
  );
}

interface StepNoteProps {
  readonly children: ReactNode;
}

function StepNote({ children }: StepNoteProps) {
  return <p className="text-chat mt-[3px]">{children}</p>;
}
