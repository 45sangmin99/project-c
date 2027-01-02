'use client';

import {
  assessmentGradeResult,
  type AssessmentGradeResult,
  type AssessmentReport,
  type WorkspaceStatus,
} from '@project-c/contracts';
import {
  Check,
  ChevronDown,
  CircleDashed,
  ListChecks,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api, describe } from '../practice/api';
import { ChoiceReview } from './choice-review';
import { assessmentLabels } from './assessment-sheet';
import s from './assessment-result.module.css';

const sourceLabels = {
  calculation: '자동 검산',
  raon: 'RAON',
};

export function AssessmentResult({
  result,
  retry,
  busy = false,
}: {
  readonly result: AssessmentReport;
  readonly retry: () => void;
  readonly busy?: boolean;
}) {
  const { total, rows, choices } = result;
  const knowledge = result.assessment === 'knowledge';
  const short =
    result.assessment === 'application' && rows.some((r) => r.id === 'short-2');
  const correct = choices.filter((item) => item.verdict === 'correct').length;
  const blank = choices.filter((item) => item.verdict === 'blank').length;
  const graded = rows.filter((r) => r.score !== null);
  const earned = graded.reduce((n, r) => n + (r.score ?? 0), 0);
  const possible = graded.reduce((n, r) => n + r.points, 0);
  const left = rows.length - graded.length;
  const incomplete = result.state !== 'complete';
  const running = busy || result.state === 'processing';
  const weakest = graded
    .filter((r) => r.score !== r.points)
    .sort((a, b) => (a.score ?? 0) / a.points - (b.score ?? 0) / b.points)[0];
  const focus = weakest ?? graded[0];
  const heading = knowledge
    ? correct === choices.length
      ? '모두 맞혔어요'
      : choices.length + '문항 중 ' + correct + '문항을 맞혔어요'
    : incomplete
      ? running
        ? '답안의 근거를 확인하고 있어요'
        : '일부 항목의 채점이 남았어요'
      : short
        ? '단답형 ' +
          rows.length +
          '문항 중 ' +
          rows.filter((r) => r.score === r.points).length +
          '문항을 맞혔어요'
        : !weakest
          ? '모든 채점 기준을 충족했어요'
          : weakest.source === 'calculation'
            ? '원장과 다른 값을 확인해 보세요'
            : (weakest.title.split(' · ').at(-1) ?? weakest.title) +
              ' 부분을 보완해 보세요';
  const hint = knowledge
    ? '정답 ' +
      correct +
      '개  ·  오답 ' +
      (choices.length - correct - blank) +
      '개  ·  미응답 ' +
      blank +
      '개'
    : incomplete
      ? (possible
          ? '확인된 ' + possible + '점 중 ' + earned + '점을 받았어요. '
          : '') +
        (running
          ? '나머지 항목을 검토하고 있어요.'
          : '확정된 점수는 그대로 두고 남은 ' +
            left +
            '개 항목만 다시 확인할 수 있어요.')
      : short
        ? '단답형은 문항당 50점이에요. 객관식은 정답 여부만 표시해요.'
        : (weakest?.detail ?? '제출한 답안과 근거를 항목별로 확인해 보세요.');
  const rate = knowledge
    ? (100 * correct) / choices.length
    : incomplete
      ? (100 * graded.length) / rows.length
      : earned;
  return (
    <div className={s.result} role="region" aria-label="시험 채점 결과">
      <div className={s.summary} role="status">
        <div className={s.ring}>
          <svg viewBox="0 0 120 120" aria-hidden>
            <circle cx="60" cy="60" r="52" />
            <circle
              cx="60"
              cy="60"
              r="52"
              pathLength="100"
              strokeDasharray={rate + ' 100'}
              strokeLinecap={rate ? 'round' : 'butt'}
            />
          </svg>
          <div>
            <span>
              {knowledge
                ? '맞힌 문항'
                : incomplete
                  ? '확인 항목'
                  : result.assessment === 'application'
                    ? short
                      ? '단답형'
                      : '서술형'
                    : '총점'}
            </span>
            <strong>
              {knowledge ? correct : incomplete ? graded.length : total}
              <small>
                {' '}
                / {knowledge ? choices.length : incomplete ? rows.length : 100}
              </small>
            </strong>
          </div>
        </div>
        <div className={s.message}>
          <div className={s.meta}>
            <span>{assessmentLabels[result.assessment]}</span>
            <span className={incomplete ? s.wait : s.ok}>
              {incomplete ? (
                <CircleDashed size={14} aria-hidden />
              ) : (
                <Check size={14} strokeWidth={2.6} aria-hidden />
              )}
              {incomplete ? (running ? '채점 중' : '일부 미확정') : '채점 완료'}
            </span>
          </div>
          <h2>{heading}</h2>
          <p>{hint}</p>
          {incomplete && !running && (
            <button type="button" onClick={retry}>
              <RefreshCw size={15} aria-hidden />
              미확정 항목 다시 채점
            </button>
          )}
        </div>
      </div>
      {choices.length > 0 && <ChoiceReview items={choices} />}
      {!knowledge && (
        <section className={s.breakdown} aria-label="항목별 결과">
          <h3>
            <ListChecks size={21} aria-hidden />
            {result.assessment === 'application'
              ? short
                ? '단답형 채점 결과'
                : '서술형 채점 결과'
              : '항목별 결과'}
          </h3>
          {rows.map((row) => {
            const ready = row.score !== null;
            const ratio = ready ? (row.score ?? 0) / row.points : 0;
            return (
              <details
                key={row.id}
                className={s.row}
                open={row.id === focus?.id && !incomplete}
              >
                <summary>
                  <span className={s.label}>
                    <strong>{row.title}</strong>
                    <small>
                      {row.source === 'raon' && (
                        <Sparkles size={12} aria-hidden />
                      )}
                      {sourceLabels[row.source]}
                    </small>
                  </span>
                  <span className={s.track} aria-hidden>
                    {ready && (
                      <span
                        className={ratio < 0.7 ? s.low : undefined}
                        style={{ width: ratio * 100 + '%' }}
                      />
                    )}
                  </span>
                  {ready ? (
                    <span className={s.points}>
                      {row.score}
                      <small> / {row.points}점</small>
                    </span>
                  ) : (
                    <span className={s.wait}>
                      {running ? '채점 중' : '미확정'}
                    </span>
                  )}
                  <ChevronDown className={s.arrow} size={18} aria-hidden />
                </summary>
                <div className={s.evidence}>
                  {row.quote && (
                    <blockquote>
                      <b>내 답안</b> “{row.quote}”
                    </blockquote>
                  )}
                  <p>{row.detail}</p>
                </div>
              </details>
            );
          })}
        </section>
      )}
    </div>
  );
}

export function AssessmentGradeGate({
  attempt,
  files,
  children,
}: {
  readonly attempt: WorkspaceStatus;
  readonly files: ReactNode;
  readonly children: ReactNode;
}) {
  if (
    attempt.provider !== 'assessment' ||
    !attempt.problemId.startsWith('rastra-')
  )
    return children;
  return (
    <GradeRequest key={attempt.attemptId} id={attempt.attemptId} files={files}>
      {children}
    </GradeRequest>
  );
}

function GradeRequest({
  id,
  files,
  children,
}: {
  id: string;
  files: ReactNode;
  children: ReactNode;
}) {
  const [result, setResult] = useState<AssessmentGradeResult>();
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(true);
  const [request, setRequest] = useState<{ retry?: number }>({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await api(
          '/' + id + '/assessment-grade',
          assessmentGradeResult,
          request,
          undefined,
          AbortSignal.any([signal, AbortSignal.timeout(55000)]),
        );
        if (signal.aborted) return;
        setResult(data);
        if (data.state === 'processing') {
          timer = setTimeout(load, 2000);
          return;
        }
      } catch (error) {
        if (signal.aborted) return;
        setFailure(describe(error));
      }
      setBusy(false);
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, request]);
  if (result?.state === 'legacy') return children;
  function retry() {
    setBusy(true);
    setFailure('');
    setRequest(result?.state === 'partial' ? { retry: result.round } : {});
  }
  return (
    <>
      {failure && (
        <div className={s.notice} role="alert">
          {failure}
          <button type="button" onClick={retry}>
            다시 불러오기
          </button>
        </div>
      )}
      {result ? (
        <AssessmentResult result={result} busy={busy} retry={retry} />
      ) : (
        busy && (
          <div className={s.notice} role="status">
            <RefreshCw size={19} className={s.spin} aria-hidden />
            제출한 답안과 채점 기준을 확인하고 있어요.
          </div>
        )
      )}
      {files}
    </>
  );
}
