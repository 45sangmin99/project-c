'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { WorkspaceStatus } from '@project-c/contracts';
import { ProctoringGate } from '@/components/proctoring/proctoring-gate';
import { finishPractice } from '@/components/proctoring/proctoring-session';
import { WorkDesktopView } from '@/components/solver/practice/work-desktop';
import {
  Submission,
  SubmittedFilesView,
} from '@/components/solver/practice/file-panes';
import { WrittenForm } from '@/components/solver/practice/submission-analysis';
import { CoachingReport } from '@/components/solver/practice/coaching-report';
import { CoachingAgent } from '@/components/solver/practice/coaching-agent';
import { PROBLEM, useDemoLink } from '../../prototype/practice/use-demo-link';

const practicePrompt = `PROBLEM.md를 읽고 대학 IT팀의 수강신청 REST API를 Python과 PostgreSQL로 구현해 줘. 최우선 목표는 마지막 한 자리에 학생 100명이 동시에 신청해도 정확히 한 명만 성공하고, 취소하면 한 자리가 복구되는 거야.

1. 학생·교수·강좌 목록, 신청·취소와 시간표 API를 만들어. 정원, 중복 신청, 18학점 상한과 시간표 충돌을 검사하고, 같은 학생의 동시 요청도 처리해. 명세에 없는 정책은 가정과 근거를 구분해서 적어.
2. 조회 후 저장할 때 생기는 경쟁 조건을 설명하고, 행 잠금과 조건부 갱신을 비교해. 학생 행을 먼저 잠그고 정원 확인과 신청 기록을 한 트랜잭션으로 처리해. 실패 시 부분 변경이 남지 않게 해.
3. 마지막 1석에 동시 요청 100건, 18·19학점 경계, 시간이 맞닿는 수업과 겹치는 수업, 중복 취소를 테스트해. 응답 수와 DB의 실제 등록 인원을 함께 검증해.
4. 초기 데이터와 /health, 실행 방법, API 오류 예시, 설계 근거, 에이전트 지침과 요청 기록을 명세대로 남겨. 실행한 테스트와 아직 확인하지 못한 항목을 구분해서 보고해.`;

const PROBLEM_HREF = `/problems/${PROBLEM.problemId}`;

interface RehearsalProps {
  /** 응시 준비 화면에서 감독을 켜고 들어왔는지 */
  readonly isProctored?: boolean;
}

function coachingReply(question: string, isMockExam: boolean): string {
  if (
    isMockExam &&
    /다음|추천/.test(question) &&
    /테스트|문제|과제|연습|평가|시험/.test(question)
  ) {
    return `다음 테스트로 **올라 마켓의 장바구니 주문과 결제 이력**을 추천해요.

이번 풀이에서 마지막 한 자리를 지키는 방법은 잘 설계했어요. 다음엔 기다리던 요청이 왜 실패하는지 설명하는 연습을 해보세요.

**재고가 1개인 상품을 두 명이 동시에 주문하면 어떻게 될까요?** 결제 성공 기록이 한 건만 남고 재고가 0개가 되는지 확인하세요. 그 주문을 취소하면 재고가 정확히 1개로 돌아오는지도 확인해 보세요.`;
  }
  if (/테스트|검증|기술/.test(question)) {
    return '정원이 한 자리 남은 강좌에 학생 100명이 동시에 신청하도록 해 보세요. 성공 응답과 실제 등록 증가량이 모두 한 건인지 확인하세요.';
  }
  if (/설계|의도|방식/.test(question)) {
    return '두 요청이 마지막 한 자리를 동시에 읽을 수 있으므로 강좌 행을 먼저 잠갔어요. 이 선택이 왜 정원 초과를 막는지 설명해 보세요.';
  }
  return '먼저 강좌 행을 잠근 요청이 30번째 학생을 등록합니다. 다음 요청은 잠금을 얻은 뒤 현재 인원 30명과 정원 30명을 다시 비교해요. 남은 자리가 없어 새 신청을 추가하지 않습니다. 답변에는 확인한 값과 그 값에 따라 달라진 동작을 함께 적어 보세요.';
}

// 실제 응시 API를 호출하지 않는다. 시연 자료는 화면을 떠나면 사라진다.
export function Rehearsal({ isProctored = false }: RehearsalProps) {
  const router = useRouter();
  const [step, setStep] = useState<'solve' | 'written' | 'result'>('solve');
  const [model, setModel] = useState<string | null>(null);
  const [start, setStart] = useState(() => Date.now());
  const [selected, setSelected] = useState('');
  const isMockExam = !isProctored;
  const { link, documents } = useDemoLink(model, isMockExam);
  const ready = model === null;
  const attempt: WorkspaceStatus = {
    attemptId: '00000000-0000-4000-8000-000000000002',
    problemId: PROBLEM.problemId,
    state: ready ? 'READY' : 'RUNNING',
    loginReady: true,
    prepareUntil: ready ? new Date(start + 300000).toISOString() : null,
    extended: false,
    pausedAt: null,
    faultAt: null,
    deadlineAt: ready
      ? null
      : new Date(start + 3 * 60 * 60 * 1000).toISOString(),
    serverTime: new Date(start).toISOString(),
    provider: ready ? null : 'raon',
    model,
    submissionId: null,
    fallbackAt: null,
    logsIncomplete: false,
    notice: null,
    submissionLimit: 100 * 1024 * 1024,
    generation: 1,
  };
  if (step === 'solve') {
    return (
      <ProctoringGate isFullHeight>
        <WorkDesktopView
          problem={PROBLEM}
          attempt={attempt}
          offset={0}
          serverNotice=""
          link={link}
          local={{
            isMockExam,
            samplePrompt: practicePrompt,
            onStart: (choice) => {
              setStart(Date.now());
              setModel(choice);
            },
            onSubmit: () => {
              // 제출해도 주소가 그대로여서 여기에서 카메라를 끈다.
              finishPractice(PROBLEM.problemId).catch(reportError);
              setStep('written');
            },
            onExit: () => {
              if (isProctored) {
                // 새로고침하면 화면 공유가 끊긴다. 문제 화면으로 나가면 감독이 끝난다.
                router.push(PROBLEM_HREF);
              } else {
                window.location.reload();
              }
            },
          }}
        />
      </ProctoringGate>
    );
  }
  return (
    <Submission
      attempt={{ ...attempt, state: 'SUBMITTED' }}
      title={PROBLEM.title + ' · 시연용 고정 점수 및 예시 답변'}
    >
      {step === 'written' ? (
        <WrittenForm
          demo
          onSubmit={async () => {
            setStep('result');
            window.scrollTo(0, 0);
          }}
        />
      ) : (
        <>
          <CoachingReport
            showStrengths
            scores={{ 기술: 98, 의도: 94, 인지: 13 }}
            feedback={{
              기술: '정원 확인과 등록을 한 트랜잭션으로 묶고, 동시 요청의 성공 건수와 실제 등록 인원을 대조하도록 했어요.',
              의도: '마지막 한 자리에 한 명만 등록되어야 한다는 목표를 정하고, 정책과 설계 선택의 근거를 남기도록 했어요.',
              인지: '설명이 부족한 상황을 가정했어요. 첫 신청이 등록된 뒤, 잠금을 기다리던 요청은 어떤 값을 다시 확인하고 왜 실패하나요?',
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
            repeated={false}
            testQuestion={isMockExam ? '다음 테스트 추천해줘' : undefined}
            ask={async ({ question }, signal) => {
              if (isMockExam) {
                await new Promise((resolve) =>
                  window.setTimeout(resolve, 3000),
                );
                signal.throwIfAborted();
              }
              return { reply: coachingReply(question, isMockExam) };
            }}
          />
        </>
      )}
      <a
        className="justify-self-start font-semibold text-ink underline underline-offset-4"
        href={
          isProctored
            ? `${PROBLEM_HREF}/prepare?proctoring=on`
            : '/demo/practice'
        }
      >
        시연 다시 시작
      </a>
    </Submission>
  );
}
