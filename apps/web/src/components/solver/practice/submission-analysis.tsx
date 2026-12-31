'use client';

import { Mascot } from '@/app/(site)/home/mascot';

import { type ReactNode, useEffect, useState } from 'react';
import {
  practiceMaterial,
  designForm,
  checkDesignSubmission,
  type PracticeMaterial,
  writtenPrompt,
  writtenResult,
  type WrittenInput,
  type WrittenResult,
} from '@project-c/contracts';
import { ActivityLog } from './activity-log';
import { FunctionalCheck } from './functional-check';
import { ResultCoach } from './result-coach';
import { CoachingReport } from './coaching-report';

import { Button } from '../../ui/button';
import { api, describe } from './api';

export function SubmissionAnalysis({
  attemptId,
  followUp,
  evidenceEnabled,
  problemId,
  children,
}: {
  readonly attemptId: string;
  readonly followUp?: boolean;
  readonly evidenceEnabled?: boolean;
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
          files={
            <>
              {result.design && (
                <section className="grid gap-3 p-5">
                  {result.design.url && (
                    <a
                      className="underline"
                      href={result.design.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      결과물 열기
                    </a>
                  )}
                  {result.design.answers.map((answer, index) => (
                    <p key={index} className="whitespace-pre-wrap break-words">
                      {index + 1}. {answer}
                    </p>
                  ))}
                </section>
              )}
              {children}
            </>
          }
          report={(entry) => (
            <>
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
              {evidenceEnabled && entry.attemptId === attemptId && (
                <ActivityLog key={attemptId} attemptId={attemptId} />
              )}
              {problemId === 'musinsa' && entry.attemptId && (
                <FunctionalCheck
                  key={entry.attemptId}
                  attemptId={entry.attemptId}
                />
              )}
            </>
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
      {problemId === 'musinsa' && (
        <FunctionalCheck key={attemptId} attemptId={attemptId} />
      )}
      <WrittenForm
        material={
          result.materialNumber
            ? practiceMaterial(problemId, result.materialNumber)
            : undefined
        }
        onSubmit={async (input) =>
          setResult(await api(path, writtenResult, input))
        }
      />
    </>
  );
}

export function WrittenForm({
  onSubmit,
  material,
}: {
  readonly material?: PracticeMaterial;
  readonly onSubmit: (input: WrittenInput) => Promise<void>;
}) {
  const form = material && designForm(material);
  const [answers, setAnswers] = useState<string[]>(
    () => form?.questions.map(() => '') ?? [''],
  );
  const [url, setUrl] = useState('');
  const complete =
    answers.slice(0, form?.required ?? answers.length).every((a) => a.trim()) &&
    (!form?.link || url.trim());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (busy || !complete) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (material) {
        const design = {
          answers: answers.filter(
            (answer, i) => i < (form?.required ?? 0) || answer.trim(),
          ),
          ...(form?.link ? { url } : {}),
        };
        const issue = checkDesignSubmission(material, design);
        if (issue) {
          setError(issue);
          return;
        }
        await onSubmit({ design });
      } else await onSubmit({ answer: answers[0] });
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
        <h2>{form ? '과제 제출' : '서술형 평가'}</h2>
        {(form?.questions ?? [writtenPrompt]).map((question, index) => (
          <label key={question} className="grid gap-2 text-body">
            {question}
            {form && index >= form.required && ' (선택)'}
            {index === 0 && (
              <span className="-mb-2">
                <Mascot typing={busy} />
              </span>
            )}
            <textarea
              className="w-full rounded-control border border-line p-4"
              value={answers[index]}
              rows={form ? 3 : 6}
              maxLength={4000}
              disabled={busy}
              required={!form || index < form.required}
              onChange={(e) =>
                setAnswers(
                  answers.map((a, i) => (i === index ? e.target.value : a)),
                )
              }
            />
          </label>
        ))}
        {form?.link && (
          <label className="grid gap-2 text-body">
            {form.link.label}
            <input
              className="w-full rounded-control border border-line p-3"
              type="url"
              required
              disabled={busy}
              value={url}
              maxLength={4096}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted">
            {form?.link
              ? 'RAON은 답변과 작업 기록을 분석해요. 외부 링크는 열지 않아요.'
              : '제출한 코드와 답안, 풀이 기록을 RAON이 분석해요.'}
          </span>
          <Button disabled={busy || !complete} type="submit">
            {busy ? '평가 중…' : '제출하고 결과 보기'}
          </Button>
        </div>
      </form>
    </section>
  );
}
