'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { WorkspaceStatus } from '@project-c/contracts';
import { WorkDesktopView } from '@/components/solver/practice/work-desktop';
import {
  Submission,
  SubmittedFilesView,
} from '@/components/solver/practice/file-panes';
import { WrittenForm } from '@/components/solver/practice/submission-analysis';
import { CoachingReport } from '@/components/solver/practice/coaching-report';
import { CoachingAgent } from '@/components/solver/practice/coaching-agent';
import { PROBLEM, useDemoLink } from './use-demo-link';

function advance(step: 'written' | 'result') {
  window.history.pushState(null, '', '?step=' + step);
  window.scrollTo(0, 0);
}

export function PracticeDemo({ hasReplay }: { readonly hasReplay: boolean }) {
  const step = useSearchParams().get('step');
  const { link, documents } = useDemoLink();
  const [selected, setSelected] = useState('');
  const [start] = useState(() => Date.now());
  const attempt: WorkspaceStatus = {
    attemptId: '00000000-0000-4000-8000-000000000001',
    problemId: PROBLEM.problemId,
    state: 'RUNNING',
    loginReady: true,
    prepareUntil: null,
    extended: false,
    pausedAt: null,
    faultAt: null,
    deadlineAt: new Date(start + 3 * 60 * 60 * 1000).toISOString(),
    serverTime: new Date(start).toISOString(),
    provider: 'raon',
    model: 'RAON',
    submissionId: null,
    fallbackAt: null,
    logsIncomplete: false,
    notice: null,
    submissionLimit: 100 * 1024 * 1024,
    generation: 1,
  };
  if (step !== 'written' && step !== 'result') {
    return (
      <WorkDesktopView
        problem={PROBLEM}
        attempt={attempt}
        offset={0}
        serverNotice=""
        link={link}
        local={{
          onSubmit: () => advance('written'),
          onExit: () =>
            window.location.assign('/problems/' + PROBLEM.problemId),
        }}
      />
    );
  }
  return (
    <Submission
      attempt={{ ...attempt, state: 'SUBMITTED' }}
      title={PROBLEM.title + ' · 데모'}
    >
      {step === 'written' ? (
        <WrittenForm onSubmit={async () => advance('result')} />
      ) : (
        <>
          {hasReplay && (
            <a
              className="text-blue-hover underline"
              href="/prototype/practice/review"
            >
              무신사 풀이 리뷰 · M12 재현
            </a>
          )}
          <CoachingReport
            retryHref="/prototype/practice"
            scores={{ 기술: 92, 의도: 84, 인지: 72 }}
            feedback={{
              기술: '강좌 단위 잠금으로 같은 강좌에 대한 동시 요청을 순서대로 처리했어요.',
              의도: '정원을 넘지 않도록 신청 인원을 확인하는 시점을 잘 선택했어요.',
              인지: '마지막 한 자리를 두 명이 동시에 신청하면 두 번째 요청은 언제 다시 정원을 확인할까요? 첫 요청이 잠금을 해제한 뒤의 처리 순서까지 설명해 보세요.',
            }}
            ranking={{
              overall: 12,
              participants: 148,
              skills: { 기술: 6, 의도: 14, 인지: 38 },
              average: { 기술: 68, 의도: 62, 인지: 59 },
            }}
            progress={{
              points: [
                { label: '12.16', score: 58 },
                { label: '12.23', score: 65 },
                { label: '12.30', score: 72 },
              ],
              summary:
                '정원 확인과 등록을 하나의 트랜잭션으로 묶어 동시 요청에 대응했어요.',
              next: '같은 학생이 두 번 신청할 때와 두 학생이 동시에 신청할 때를 나누어 테스트해 보세요.',
            }}
          />
          <SubmittedFilesView
            files={link.files}
            loading={false}
            notice=""
            file={documents.find(({ path }) => path === selected) ?? null}
            open={setSelected}
          />
          <CoachingAgent
            repeated
            ask={async ({ question }) => ({
              reply: question.includes('테스트')
                ? '정원이 한 자리 남은 강좌에 서로 다른 학생 100명의 요청을 동시에 보내 보세요. 성공 응답과 실제 등록 건수가 모두 한 건인지 확인하세요.'
                : '지난번에는 정원만 확인했지만 이번에는 강좌 행을 먼저 잠갔어요. 대기하던 요청이 잠금을 얻은 뒤 최신 인원을 다시 읽는 이유까지 설명하면 좋아요.',
            })}
          />
        </>
      )}
    </Submission>
  );
}
