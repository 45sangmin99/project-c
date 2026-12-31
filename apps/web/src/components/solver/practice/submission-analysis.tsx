'use client';

import { type ReactNode, useEffect, useState } from 'react';
import {
  writtenPrompt,
  writtenResult,
  type WrittenInput,
  type WrittenResult,
} from '@project-c/contracts';
import { ResultCoach } from './result-coach';
import { CoachingReport } from './coaching-report';

import { Button } from '../../ui/button';
import { api, describe } from './api';

export function SubmissionAnalysis({
  attemptId,
  followUp,
  problemId,
  children,
}: {
  readonly attemptId: string;
  readonly followUp?: boolean;
  readonly problemId: string;
  readonly children: ReactNode;
}) {
  const path = '/' + attemptId + '/analysis/written';
  const [result, setResult] = useState<WrittenResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api(path, writtenResult, undefined, undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(describe(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path, retry]);
  useEffect(() => {
    if (!followUp || result?.state !== 'written') return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void api(path, writtenResult, undefined, undefined, controller.signal)
        .then((next) => {
          if (!controller.signal.aborted && next.state === 'complete')
            setResult(next);
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError('연결을 확인하고 다시 시도해 주세요.');
        });
    }, 20000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [followUp, path, result?.state]);
  if (!result)
    return (
      <section role="status" className="p-6">
        {busy ? (
          '평가 기록을 확인하고 있어요.'
        ) : (
          <>
            {error}{' '}
            <Button
              onClick={() => {
                setBusy(true);
                setError('');
                setRetry((n) => n + 1);
              }}
            >
              다시 시도
            </Button>
          </>
        )}
      </section>
    );
  if (result.state === 'complete') {
    const { grade, ranking, points, rounds = [] } = result;
    const index = rounds.findIndex((r) => r.attemptId === attemptId);
    const multiple = index >= 0 && rounds.length > 1;
    return (
      <>
        <ResultCoach
          files={children}
          report={(entry) => (
            <CoachingReport
              round={multiple ? entry.round : undefined}
              review={multiple ? undefined : { attemptId, problemId }}
              retryHref={'/problems/' + problemId}
              scores={entry.scores}
              ranking={entry.attemptId === attemptId ? ranking : undefined}
              feedback={entry.feedback ?? grade.feedback}
              progress={
                !multiple && points.length > 1
                  ? { points, summary: grade.summary, next: grade.next }
                  : undefined
              }
            />
          )}
          key={attemptId}
          current={index < 0 ? 0 : index}
          entries={(index < 0
            ? [
                {
                  round: 1,
                  attemptId,
                  label: '',
                  scores: grade.scores,
                  summary: grade.summary,
                  next: grade.next,
                },
              ]
            : rounds
          ).map((r) => ({
            ...r,
            href: '/problems/' + problemId + '/review?attempt=' + r.attemptId,
          }))}
        />
      </>
    );
  }
  return (
    <>
      {followUp && (
        <p role="status">
          {error ||
            '답변 전 10분 연속 연결이 끊기면 미완료로 처리하고 파일과 행동 기록을 삭제합니다.'}
        </p>
      )}
      <WrittenForm
        onSubmit={async (input) =>
          setResult(await api(path, writtenResult, input))
        }
      />
    </>
  );
}

export function WrittenForm({
  onSubmit,
}: {
  readonly onSubmit: (input: WrittenInput) => Promise<void>;
}) {
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (busy || !answer.trim()) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSubmit({ answer });
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="p-6 md:p-8">
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2>서술형 평가</h2>
        <label htmlFor="written-answer" className="text-body">
          {writtenPrompt}
        </label>
        <textarea
          id="written-answer"
          className="w-full rounded-control border border-line p-4"
          value={answer}
          rows={6}
          maxLength={4000}
          disabled={busy}
          required
          onChange={(e) => setAnswer(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted">
            제출한 코드와 답안, 풀이 기록을 RAON이 분석해요.
          </span>
          <Button disabled={busy || !answer.trim()} type="submit">
            {busy ? '평가 중…' : '제출하고 결과 보기'}
          </Button>
        </div>
      </form>
    </section>
  );
}
