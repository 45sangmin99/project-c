'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  getAnswerTarget,
  saveAnswers,
  type AnswerTarget,
} from '../report/submitted-answers';
import { ButtonLink } from '../ui/button';
import { MetaLine } from '../ui/layout';
import { PostQuestions } from './post-questions';
import { TimeLeft } from './time-left';

const SOON_SECONDS = 60;

interface AnswerSessionProps {
  readonly problemId: string;
  readonly isSample: boolean;
  readonly problemTitle: string;
  readonly questions: readonly string[];
  readonly secondsLeft: number;
}

/** 수동 제출과 시간 만료 모두 같은 리포트로 이동한다. */
export function AnswerSession({
  problemId,
  isSample,
  problemTitle,
  questions,
  secondsLeft,
}: AnswerSessionProps) {
  const router = useRouter();
  const [answers, setAnswers] = useState<readonly string[]>(() =>
    questions.map(() => ''),
  );
  const [hasError, setHasError] = useState(false);
  const [target, setTarget] = useState<AnswerTarget | null>();
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  // 이전 브라우저 풀이의 답변을 저장한 뒤에는 그 풀이의 파일과 답변을 보여 준다.
  const result =
    '/problems/' +
    encodeURIComponent(problemId) +
    (isSample ? '/result' : '/result?source=browser');

  useEffect(() => {
    let active = true;
    void getAnswerTarget(problemId, isSample)
      .then((target) => {
        if (active) {
          setTarget(target);
        }
      })
      .catch(() => {
        if (active) {
          setTarget(null);
          setHasError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [problemId, isSample]);

  async function submit() {
    if (!target || lock.current) {
      return;
    }
    lock.current = true;
    setSaving(true);
    setHasError(false);
    try {
      if (await saveAnswers(target, answers)) {
        router.replace(result);
        return;
      }
    } catch {
      // 계정 변경과 연결 실패 모두 작성한 답변을 이 화면에 남겨 둔다.
    }
    lock.current = false;
    setSaving(false);
    setHasError(true);
  }

  if (target === undefined) {
    return (
      <p role="status" className="container py-12">
        제출 기록을 확인하고 있습니다.
      </p>
    );
  }
  if (target === null) {
    return (
      <main className="container py-12">
        <p role="alert" className="mb-4">
          {hasError
            ? '계정 또는 제출 기록을 확인하지 못했습니다.'
            : '답변을 기다리는 제출 기록이 없습니다.'}
        </p>
        <ButtonLink href={result}>제출 기록 확인</ButtonLink>
      </main>
    );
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
        {hasError && (
          <p role="alert">
            답변을 저장하지 못했습니다. 질문을 열었던 계정과 제출 기록이
            그대로인지 확인한 뒤 다시 시도하세요.
          </p>
        )}
        {saving && <p role="status">답변을 저장하고 있습니다.</p>}
        <div inert={saving}>
          <PostQuestions
            questions={questions}
            answers={answers}
            onChange={setAnswers}
            onSubmit={submit}
          />
        </div>
      </main>
    </>
  );
}
