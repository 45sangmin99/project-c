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
  type WorkspaceStatus,
  type WrittenResult,
} from '@project-c/contracts';
import { loadWritten } from './load-written';
import { ActivityLog } from './activity-log';
import { FunctionalCheck } from './functional-check';
import { ResultCoach } from './result-coach';
import { CoachingReport } from './coaching-report';

import { Button } from '../../ui/button';
import { api, attemptPath, describe } from './api';
import { trialHref } from './event-trial';

export function SubmissionAnalysis({
  attemptId,
  trial,
  onAnalysisAccepted,
  followUp,
  evidenceEnabled,
  problemId,
  children,
}: {
  readonly attemptId: string;
  readonly trial?: WorkspaceStatus['trial'];
  readonly onAnalysisAccepted?: () => void;
  readonly followUp?: boolean;
  readonly evidenceEnabled?: boolean;
  readonly problemId: string;
  readonly children: ReactNode;
}) {
  const path = attemptPath(attemptId, !!trial) + '/analysis/written';
  const [result, setResult] = useState<WrittenResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (trial?.analysisPending) return;
    const controller = new AbortController();
    setError('');
    setBusy(true);
    loadWritten(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(describe(err));
          setResult(undefined);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path, retry, trial?.reviewed, trial?.analysisPending]);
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
  if (trial?.analysisPending) {
    return (
      <section className="grid gap-4 p-6">
        <p role="status">
          제출한 파일과 답안을 검토하고 있어요. 이 창을 닫아도 같은 브라우저에서
          결과를 확인할 수 있어요.
        </p>
        {children}
      </section>
    );
  }
  if (!result)
    return (
      <section role="status" className="p-6">
        {busy ? (
          problemId === 'officeagent-documents' && !trial ? (
            '풀이를 읽고 질문을 준비하고 있어요.'
          ) : (
            '평가 기록을 확인하고 있어요.'
          )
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
    const index = trial
      ? -1
      : rounds.findIndex((r) => r.attemptId === attemptId);
    const multiple = index >= 0 && rounds.length > 1;
    return (
      <>
        <ResultCoach
          isTrial={!!trial}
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
                review={
                  multiple || trial ? undefined : { attemptId, problemId }
                }
                retryHref={trial ? undefined : '/problems/' + problemId}
                scores={entry.scores}
                ranking={
                  !trial && entry.attemptId === attemptId ? ranking : undefined
                }
                feedback={entry.feedback ?? grade.feedback}
                progress={
                  !trial && !multiple && points.length > 1
                    ? { points, summary: grade.summary, next: grade.next }
                    : undefined
                }
              />
              {result.office && entry.attemptId === attemptId && (
                <section className="grid gap-3 p-5">
                  <h3>채점 기록</h3>
                  <p>{result.office.plan.reason}</p>
                  <p className="whitespace-pre-line">
                    {result.office.plan.question}
                  </p>
                  <p className="text-sm text-muted">
                    기술 점수는 제출 코드 검토 결과입니다. 서버를 실행해 검증한
                    점수는 아닙니다.
                  </p>
                  {result.office.checks.map((c) => (
                    <details key={c.id} className="border-b border-line pb-2">
                      <summary className="cursor-pointer">
                        {c.pass ? '✓' : '–'} {c.title}　{c.pass ? c.points : 0}{' '}
                        / {c.points}
                      </summary>
                      <p>{c.pass ? c.good : c.tip}</p>
                      {c.evidence.map((e, i) => {
                        const before = result.office?.plan.initial.find(
                          (r) => r.id === c.id,
                        )?.evidence[i];
                        return (
                          <p
                            key={e.criterion}
                            className="break-all text-sm text-muted"
                          >
                            {e.criterion}　
                            {before &&
                              (before.source || '대화 근거 부족') + ' → '}
                            {e.source || '근거 미확인'}
                          </p>
                        );
                      })}
                    </details>
                  ))}
                </section>
              )}
              {evidenceEnabled && entry.attemptId === attemptId && (
                <ActivityLog
                  key={attemptId}
                  attemptId={attemptId}
                  isTrial={!!trial}
                />
              )}
              {!trial && problemId === 'musinsa' && entry.attemptId && (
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
            href: trial
              ? trialHref(problemId, attemptId, 'review')
              : '/problems/' + problemId + '/review?attempt=' + r.attemptId,
          }))}
        />
      </>
    );
  }
  const material = result.materialNumber
    ? practiceMaterial(problemId, result.materialNumber)
    : undefined;
  const interview = material && designForm(material).interview;
  return (
    <>
      {followUp && (
        <p role="status">
          {error ||
            '답변 전 10분 연속 연결이 끊기면 미완료로 처리하고 파일과 행동 기록을 삭제합니다.'}
        </p>
      )}
      {trial?.analysisError && <p role="alert">{trial.analysisError}</p>}
      {!trial && problemId === 'musinsa' && (
        <FunctionalCheck key={attemptId} attemptId={attemptId} />
      )}
      <WrittenForm
        trialMode={!!trial}
        office={result.officeToken}
        officeQuestion={result.officeQuestion}
        initial={result.input}
        material={material}
        onSubmit={async (input) => {
          const next = await api(path, writtenResult, input);
          if (
            !trial &&
            next.state === 'complete' &&
            (next.office || interview)
          ) {
            setResult(next);
            try {
              sessionStorage.setItem('review:' + attemptId, 'open');
            } catch {}
            location.assign(
              '/problems/' + problemId + '/review?attempt=' + attemptId,
            );
            return;
          }
          if (trial && next.state === 'written') {
            setResult(undefined);
            setBusy(true);
            onAnalysisAccepted?.();
          } else {
            setResult(next);
          }
        }}
      />
      {trial && children}
    </>
  );
}

export function WrittenForm({
  trialMode = false,
  office,
  officeQuestion,
  onSubmit,
  initial,
  material,
}: {
  readonly trialMode?: boolean;
  readonly office?: string;
  readonly officeQuestion?: string;
  readonly material?: PracticeMaterial;
  readonly initial?: WrittenInput;
  readonly onSubmit: (input: WrittenInput) => Promise<void>;
}) {
  const form = material && designForm(material);
  const prompts = officeQuestion?.split('\n');
  const guided =
    !!office && !!prompts && prompts.length > 1 && form?.questions.length === 1;
  const [answers, setAnswers] = useState<string[]>(() => {
    if (guided) {
      const saved =
        initial && 'design' in initial ? initial.design.answers[0] : '';
      const parts = saved?.split(/\n\n(?=\d+\. )/);
      return prompts.map((_, i) =>
        parts?.length === prompts.length
          ? parts[i].replace(/^\d+\. /, '')
          : i === 0
            ? (saved ?? '')
            : '',
      );
    }
    if (initial && 'answer' in initial) return [initial.answer];
    return (
      form?.questions.map(
        (_, i) =>
          (initial && 'design' in initial
            ? initial.design.answers[i]
            : undefined) ?? '',
      ) ?? ['']
    );
  });
  const [url, setUrl] = useState(
    initial && 'design' in initial ? (initial.design.url ?? '') : '',
  );
  const combined = guided
    ? answers.map((v, i) => i + 1 + '. ' + v.trim()).join('\n\n')
    : '';
  const complete =
    combined.length <= 4000 &&
    answers
      .slice(0, guided ? answers.length : (form?.required ?? answers.length))
      .every((a) => a.trim()) &&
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
          answers: guided
            ? [combined]
            : answers.filter(
                (answer, i) => i < (form?.required ?? 0) || answer.trim(),
              ),
          ...(form?.link ? { url } : {}),
        };
        const issue = checkDesignSubmission(material, design);
        if (issue) {
          setError(issue);
          return;
        }
        await onSubmit(office ? { design, officeConsent: office } : { design });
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
        <h2>
          {office || form?.interview
            ? '내 풀이 설명하기'
            : form
              ? '과제 제출'
              : '서술형 평가'}
        </h2>
        {(officeQuestion
          ? guided
            ? prompts
            : [officeQuestion]
          : (form?.questions ?? [writtenPrompt])
        ).map((question, index) => (
          <label key={question} className="grid gap-2 text-body">
            {question}
            {!guided && form && index >= form.required && ' (선택)'}
            {index === 0 && !guided && !form?.interview && (
              <span className="-mb-2">
                <Mascot typing={busy} />
              </span>
            )}
            <textarea
              className="w-full rounded-control border border-line p-4"
              value={answers[index]}
              rows={guided || form?.interview ? 3 : office || !form ? 6 : 3}
              maxLength={4000}
              disabled={busy}
              required={guided || !form || index < form.required}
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
          {guided && (
            <span className="text-sm text-muted">
              {combined.length > 4000
                ? '답안을 ' + (combined.length - 4000) + '자 줄여 주세요.'
                : '답안 전체 ' + combined.length + ' / 4,000자'}
            </span>
          )}
          {!office && form?.link && (
            <span className="text-sm text-muted">
              외부 링크의 내용은 자동 평가에 포함되지 않아요.
            </span>
          )}
          <Button disabled={busy || !complete} type="submit">
            {busy
              ? '평가 중…'
              : office || (form?.interview && !trialMode)
                ? '제출하고 풀이 복기'
                : '제출하고 결과 보기'}
          </Button>
        </div>
      </form>
    </section>
  );
}
