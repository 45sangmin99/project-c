'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  getAttempt,
  openQuestions,
  saveQuestionDraft,
  finishQuestions,
  type QuestionSession,
} from '../solver/attempt';
import { MetaLine } from '../ui/layout';
import { PostQuestions } from './post-questions';
import { TimeLeft } from './time-left';

const SOON_SECONDS = 60;

interface AnswerSessionProps {
  readonly problemId: string;
  readonly problemTitle: string;
  readonly questions: readonly string[];
  readonly isExam: boolean;
  readonly isSample: boolean;
}

/** 수동 제출과 시간 만료 모두 같은 리포트로 이동한다. */
export function AnswerSession({
  problemId,
  problemTitle,
  questions,
  isExam,
  isSample,
}: AnswerSessionProps) {
  const router = useRouter();
  const { storageId, resultHref } = getAttempt(problemId, isExam);
  const count = questions.length;
  const [session, setSession] = useState<QuestionSession | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    const restored = openQuestions({ storageId, isSample, count });
    if (!restored) {
      router.replace(resultHref);
      return;
    }
    setSession(restored);
    setSecondsLeft(
      Math.max(0, Math.ceil((restored.deadline - Date.now()) / 1000)),
    );
  }, [storageId, isSample, count, resultHref, router]);

  function submit() {
    if (!session || submittedRef.current) {
      return;
    }
    if (!finishQuestions({ storageId, isSample, count }, session)) {
      setHasError(true);
      return;
    }
    submittedRef.current = true;
    router.replace(resultHref);
  }

  function changeAnswers(answers: readonly string[], current: number) {
    if (!session || submittedRef.current) {
      return;
    }
    if (Date.now() >= session.deadline) {
      submit();
      return;
    }
    const next = { ...session, answers: [...answers], current };
    setSession(next);
    setDraftError(!saveQuestionDraft({ storageId, isSample }, next));
  }

  if (!session) {
    return null;
  }
  return (
    <>
      <header className="flex min-h-16 flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-(--st-edge) bg-surface px-10 py-2.5 max-lg:px-(--page-margin)">
        <div className="min-w-0 flex-auto">
          <h1 className="title-panel">{problemTitle}</h1>
          <MetaLine>
            <span>제출 후 질문</span>
            <span>{isExam ? '시험' : '연습'}</span>
          </MetaLine>
        </div>
        <TimeLeft
          seconds={secondsLeft}
          soonSeconds={SOON_SECONDS}
          onEnd={submit}
        />
      </header>
      <main className="px-10 pt-12 pb-14 max-lg:px-(--page-margin) max-lg:pt-7.5 max-lg:pb-10">
        {draftError && !hasError && (
          <p role="alert">
            답변을 임시 저장하지 못했습니다. 제출할 때까지 이 창을 열어 두세요.
          </p>
        )}
        {hasError && (
          <p role="alert">
            답변을 저장하지 못했습니다. 브라우저 저장 공간을 확인하고 다시
            제출하세요.
          </p>
        )}
        <PostQuestions
          questions={questions}
          answers={session.answers}
          initialCurrent={session.current}
          onChange={changeAnswers}
          onSubmit={submit}
        />
      </main>
    </>
  );
}
