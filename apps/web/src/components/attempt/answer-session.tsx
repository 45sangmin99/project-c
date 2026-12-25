'use client';

import { IconListCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { Chip } from '../ui/chip';
import { MetaLine } from '../ui/layout';
import { GradingNotice } from './grading-notice';
import { PostQuestions } from './post-questions';
import { TimeLeft } from './time-left';

const SOON_SECONDS = 60;

interface AnswerSessionProps {
  readonly problemTitle: string;
  readonly questions: readonly string[];
  readonly secondsLeft: number;
}

/** 답변을 제출하거나 시간이 끝나면 같은 자리에서 채점 중으로 바뀐다. */
export function AnswerSession({
  problemTitle,
  questions,
  secondsLeft,
}: AnswerSessionProps) {
  const [answers, setAnswers] = useState<readonly string[]>(() =>
    questions.map(() => ''),
  );
  // 답변 API가 생기면 제출할 때 answers를 보낸다.
  const [isSubmitted, setIsSubmitted] = useState(false);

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
        {isSubmitted ? (
          <Chip icon={IconListCheck} tone="active">
            채점 중
          </Chip>
        ) : (
          <TimeLeft
            seconds={secondsLeft}
            soonSeconds={SOON_SECONDS}
            onEnd={() => setIsSubmitted(true)}
          />
        )}
      </header>
      {isSubmitted ? (
        <main className="flex">
          <GradingNotice />
        </main>
      ) : (
        <main className="px-10 pt-12 pb-14 max-lg:px-(--page-margin) max-lg:pt-[30px] max-lg:pb-10">
          <PostQuestions
            questions={questions}
            answers={answers}
            onChange={setAnswers}
            onSubmit={() => setIsSubmitted(true)}
          />
        </main>
      )}
    </>
  );
}
