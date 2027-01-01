import { RATES, type CriterionResult, type Trace } from '@project-c/contracts';
import { useState } from 'react';
import { Button, TextButton } from '@/components/ui/button';
import { Field, Select, TextArea } from '@/components/ui/fields';
import { ActionRow } from '@/components/ui/layout';
import type { ScoredCriterion } from '../assessment/scoring';
import { formatScore, meetsCriterion, reviewResults } from './analysis';
import { describeTrace, EvidenceLinks, type TraceContext } from './trace-panel';

interface ReviewProps extends TraceContext {
  readonly item: ScoredCriterion;
  readonly onReview: (results: CriterionResult[]) => Promise<boolean>;
}

const OPTIONS: readonly CriterionResult['rate'][] = [
  ...RATES,
  'pending',
  'not-applicable',
];

function describeRate(rate: CriterionResult['rate']): string {
  if (rate === 'pending') {
    return '판정 보류';
  }
  return rate === 'not-applicable' ? '해당 없음' : `${rate}%`;
}

interface ReviewFormProps extends ReviewProps {
  readonly traces: readonly Trace[];
  readonly onClose: () => void;
}

function ReviewForm({
  item,
  attempt,
  traces,
  onReview,
  onClose,
}: ReviewFormProps) {
  const { result, criterion } = item;
  const [rate, setRate] = useState(result.rate);
  const [reasoning, setReasoning] = useState('');
  const [traceIds, setTraceIds] = useState(() =>
    result.traceIds.filter((id) => traces.some((trace) => trace.id === id)),
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <form
      className="bg-soft rounded-panel mt-4 grid gap-4 p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !reasoning.trim()) {
          return;
        }
        setBusy(true);
        const saved = await onReview(
          reviewResults(attempt.results, {
            criterionId: criterion.id,
            rate,
            reasoning,
            traceIds,
          }),
        );
        setBusy(false);
        if (saved) {
          onClose();
        } else {
          setFailed(true);
        }
      }}
    >
      <p className="text-cell">{criterion.scoringGuide}</p>
      <Field label="판정">
        <Select
          value={rate}
          onChange={(event) => {
            const choice = OPTIONS.find(
              (value) => String(value) === event.target.value,
            );
            if (choice !== undefined) {
              setRate(choice);
            }
          }}
        >
          {OPTIONS.map((value) => (
            <option key={value} value={value}>
              {describeRate(value)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="검토 사유">
        <TextArea
          required
          value={reasoning}
          rows={3}
          onChange={(event) => setReasoning(event.target.value)}
          placeholder="확인한 기록과 판정 근거를 남겨 주세요."
        />
      </Field>
      {traces.length > 0 && (
        <details>
          <summary className="label-button cursor-pointer">
            근거 기록 선택 · {traceIds.length}건 연결
          </summary>
          <div className="mt-2 grid max-h-40 gap-2 overflow-auto">
            {traces.map((trace) => (
              <label
                key={trace.id}
                className="text-cell flex min-w-0 items-start gap-2"
              >
                <input
                  type="checkbox"
                  checked={traceIds.includes(trace.id)}
                  onChange={(event) =>
                    setTraceIds(
                      event.target.checked
                        ? [...traceIds, trace.id]
                        : traceIds.filter((id) => id !== trace.id),
                    )
                  }
                />
                <span>
                  {describeTrace(trace, attempt.startedAt)} {trace.fileName}
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
      {failed && (
        <p role="alert" className="text-cell text-retry-ink">
          검토 내용을 저장하지 못했습니다. 입력한 내용을 확인하고 다시
          시도하세요.
        </p>
      )}
      <ActionRow>
        <Button onClick={onClose}>취소</Button>
        <Button
          type="submit"
          variant="primary"
          disabled={busy || !reasoning.trim()}
        >
          판정 저장
        </Button>
      </ActionRow>
    </form>
  );
}

export function CriterionReview({ item, onReview, ...context }: ReviewProps) {
  const [isEditing, setEditing] = useState(false);
  const { criterion, result, problem, points, maxPoints } = item;
  const traces = context.attempt.traces.filter(
    (trace) => trace.problemId === problem.id,
  );
  const attached = traces.filter((trace) => result.traceIds.includes(trace.id));
  const label =
    points === null
      ? '판정 보류'
      : result.rate === 'not-applicable'
        ? '해당 없음'
        : meetsCriterion(item)
          ? '충족'
          : '미충족';
  return (
    <article className="min-w-0 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="title-sub">{criterion.name}</h3>
        <span className="label-field tabular-nums">
          {maxPoints > 0 && (
            <>
              {points === null ? '—' : formatScore(points)} /{' '}
              {formatScore(maxPoints)}점 ·{' '}
            </>
          )}
          {label}
        </span>
      </div>
      <p className="text-caption text-muted mt-1">
        {problem.title} · {criterion.skill} ·{' '}
        {criterion.gate === 'quality' ? 'Quality' : 'Functional'} Gate
        {criterion.isMandatory && ' · 필수'} · 충족 기준{' '}
        {criterion.minimumPassRate}%
      </p>
      <p className="text-cell mt-3 whitespace-pre-line">{result.reasoning}</p>
      {result.rate === 'not-applicable' && points === null && (
        <p className="text-caption text-caution-ink mt-1">
          이 역량의 항목이 모두 제외되어 배점을 확정할 수 없습니다.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <EvidenceLinks traces={attached} {...context} />
        {!isEditing && (
          <TextButton
            aria-label={`${criterion.name} 판정 검토`}
            onClick={() => setEditing(true)}
          >
            판정 검토
          </TextButton>
        )}
      </div>
      {attached.length < result.traceIds.length && (
        <p className="text-caption text-caution-ink">
          일부 근거 기록을 찾을 수 없습니다.
        </p>
      )}
      {isEditing && (
        <ReviewForm
          item={item}
          traces={traces}
          onReview={onReview}
          onClose={() => setEditing(false)}
          {...context}
        />
      )}
    </article>
  );
}
