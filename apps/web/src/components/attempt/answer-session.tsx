'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveAnswers } from '../report/submitted-answers';
import { MetaLine } from '../ui/layout';
import { PostQuestions } from './post-questions';
import { TimeLeft } from './time-left';

const SOON_SECONDS = 60;

interface AnswerSessionProps {
  readonly problemId: string;
  readonly problemTitle: string;
  readonly questions: readonly string[];
  readonly secondsLeft: number;
}

/** 수동 제출과 시간 만료 모두 같은 리포트로 이동한다. */
export function AnswerSession({
  problemId,
  problemTitle,
  questions,
  secondsLeft,
}: AnswerSessionProps) {
  const router = useRouter();
  const [answers, setAnswers] = useState<readonly string[]>(() =>
    questions.map(() => ''),
  );
  function submit() {
    saveAnswers(problemId, answers);
    router.replace(`/problems/${encodeURIComponent(problemId)}/result`);
  }

  return (
    <>
      <header className="flex min-h-[66px] flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-(--st-edge) bg-surface px-10 py-[9px] max-lg:px-(--page-margin)">
        <div className="min-w-0 flex-[1_1_260px]">
          <h1 className="title-panel">{problemTitle}</h1>
          <MetaLine>
            <span>제출 후 질문</span>
            <span>연습</span>
          </MetaLine>
        </div>
        <TimeLeft
          seconds={secondsLeft}
          soonSeconds={SOON_SECONDS}
          onEnd={submit}
        />
      </header>
      <main className="px-10 pt-12 pb-14 max-lg:px-(--page-margin) max-lg:pt-[30px] max-lg:pb-10">
        <PostQuestions
          questions={questions}
          answers={answers}
          onChange={setAnswers}
          onSubmit={submit}
        />
      </main>
    </>
  );
}
