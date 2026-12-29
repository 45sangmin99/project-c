'use client';

import { useEffect, useState } from 'react';
import {
  writtenFile,
  writtenPrompt,
  writtenReply,
  writtenResult,
  type WrittenInput,
  type WrittenResult,
} from '@project-c/contracts';
import { CoachingReport } from './coaching-report';
import { CoachingAgent } from './coaching-agent';
import { Button } from '../../ui/button';
import { api, describe } from './api';

export function SubmissionAnalysis({
  attemptId,
  files,
  loading,
}: {
  readonly attemptId: string;
  readonly files: { path: string; size: number }[];
  readonly loading: boolean;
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
    const { grade, ranking, points } = result;
    return (
      <>
        <CoachingReport
          scores={grade.scores}
          ranking={ranking}
          feedback={grade.feedback}
          progress={
            points.length > 1
              ? { points, summary: grade.summary, next: grade.next }
              : undefined
          }
        />
        <CoachingAgent
          repeated={points.length > 1}
          ask={(question, signal) =>
            api(path + '/chat', writtenReply, question, undefined, signal)
          }
        />
      </>
    );
  }
  return (
    <WrittenForm
      files={files}
      loading={loading}
      onSubmit={async (input) =>
        setResult(await api(path, writtenResult, input))
      }
    />
  );
}

export function WrittenForm({
  files,
  loading,
  onSubmit,
}: {
  readonly files: { path: string; size: number }[];
  readonly loading: boolean;
  readonly onSubmit: (input: WrittenInput) => Promise<void>;
}) {
  const [answer, setAnswer] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = files.filter(
    (f) => f.size > 0 && f.size <= 2097152 && writtenFile.test(f.path),
  );
  if (!loading && !options.length)
    return (
      <section className="grid gap-3 p-6">
        <h2>서술형 평가</h2>
        <p>
          구현 내용을 확인할 수 있는 2MB 이하의 텍스트 파일이 없어요. 제출한
          파일 목록을 확인해 주세요.
        </p>
      </section>
    );
  const file = selected || (options.length === 1 ? options[0].path : undefined);
  async function submit() {
    if (busy || !answer.trim() || !file) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit({ answer, file });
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
        {options.length > 0 && (
          <select
            className="w-full min-w-0 rounded-control border border-line p-3"
            aria-label="구현 파일"
            value={file ?? ''}
            onChange={(e) => setSelected(e.target.value)}
            required
            disabled={busy}
          >
            <option value="" disabled>
              설명할 파일을 선택해 주세요
            </option>
            {options.map((f) => (
              <option key={f.path} value={f.path}>
                {f.path}
              </option>
            ))}
          </select>
        )}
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
            선택한 파일과 답안, 풀이 기록을 RAON이 분석해요.
          </span>
          <Button
            disabled={
              busy || loading || !answer.trim() || (!file && options.length > 0)
            }
            type="submit"
          >
            {busy ? '평가 중…' : '제출하고 결과 보기'}
          </Button>
        </div>
      </form>
    </section>
  );
}
