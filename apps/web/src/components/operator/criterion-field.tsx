import { useId } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { TextArea } from '../ui/fields';
import {
  createEvidenceId,
  createPointsId,
  getCriterionStatus,
  isEvidenceRecord,
  type CriterionDraft,
  type EvidenceItem,
  type GradingCriterion,
} from './grading';

const DECISIONS = [
  { value: 'score', label: '점수' },
  { value: 'unable', label: '판단할 수 없음' },
] as const;

interface CriterionFieldProps {
  /** 기록 옆의 버튼에 적힌 번호와 같다. */
  readonly number: number;
  readonly criterion: GradingCriterion;
  readonly draft: CriterionDraft;
  readonly items: readonly EvidenceItem[];
  readonly isActive: boolean;
  readonly isReadOnly: boolean;
  /** 제출하려고 한 뒤에는 빈 항목도 알려 준다. */
  readonly shouldShowEmpty: boolean;
  readonly onChange: (change: Partial<CriterionDraft>) => void;
  readonly onFocusChange: (isFocused: boolean) => void;
}

export function CriterionField({
  number,
  criterion,
  draft,
  items,
  isActive,
  isReadOnly,
  shouldShowEmpty,
  onChange,
  onFocusChange,
}: CriterionFieldProps) {
  const { id, name, maxPoints, question } = criterion;
  const decisionName = useId();
  const reasonId = useId();
  const errorId = useId();
  const status = getCriterionStatus(criterion, draft);
  const isUnable = draft.decision === 'unable';
  const records = items
    .filter(isEvidenceRecord)
    .filter((record) => draft.recordIds.includes(record.id));

  let error: string | null = null;
  if (status === 'invalid') {
    error = `0부터 ${maxPoints}까지의 정수로 적어 주세요.`;
  } else if (status === 'empty' && shouldShowEmpty) {
    error = '점수를 넣거나 판단할 수 없음을 골라 주세요.';
  }

  return (
    <fieldset
      className="border-t border-divider pt-3.5 pb-4"
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
    >
      <legend className="float-start flex w-full items-center gap-[9px] text-[1rem] leading-normal font-bold text-ink">
        <span
          className={joinClassNames(
            'text-caption grid size-6 shrink-0 place-items-center rounded-control border leading-none font-bold',
            isActive
              ? 'border-blue-hover bg-blue-hover text-on-fill'
              : 'border-control-border-hover bg-surface',
          )}
        >
          {number}
        </span>
        {name}
      </legend>
      <p className="text-caption clear-both pt-[3px]">{question}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-[18px]">
        {DECISIONS.map(({ value, label }) => (
          <div key={value} className="flex items-center gap-2">
            <label className="label-button inline-flex min-h-9 items-center gap-[7px] whitespace-nowrap text-ink">
              <input
                type="radio"
                name={decisionName}
                className="m-0 size-4 accent-blue-hover"
                checked={draft.decision === value}
                disabled={isReadOnly}
                onChange={() => onChange({ decision: value })}
              />
              {label}
            </label>
            {value === 'score' && (
              <span
                className={joinClassNames(
                  'inline-flex items-center gap-[7px] tabular-nums',
                  isUnable && 'invisible',
                )}
              >
                <input
                  id={createPointsId(id)}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`${name} 점수, ${maxPoints}점 만점`}
                  aria-invalid={error !== null}
                  aria-describedby={error === null ? undefined : errorId}
                  className={joinClassNames(
                    'h-9 w-[62px] rounded-control border bg-surface px-[9px] text-end font-sans text-[1rem] font-bold text-ink tabular-nums focus-visible:border-(--input-focus) focus-visible:shadow-(--shadow-focus) focus-visible:outline-0',
                    error === null ? 'border-input-border' : 'border-red',
                  )}
                  value={draft.points}
                  readOnly={isReadOnly}
                  onChange={(event) => onChange({ points: event.target.value })}
                />
                / {maxPoints}
              </span>
            )}
          </div>
        ))}
      </div>
      <p
        id={errorId}
        aria-live="polite"
        className="text-caption text-red-hover not-empty:mt-1"
      >
        {error}
      </p>
      <div className="text-cell mt-1.5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
          <label htmlFor={reasonId} className="font-medium text-ink">
            {isUnable ? '판단할 수 없는 이유' : '점수를 준 이유'}
          </label>
          <span className="text-caption inline-flex flex-wrap items-center gap-x-2.5">
            근거
            {records.length === 0 && <span>고른 기록 없음</span>}
            {records.map((record) => (
              <a
                key={record.id}
                href={`#${createEvidenceId(record.id)}`}
                className="inline-flex min-h-6 items-center font-semibold text-blue-hover tabular-nums underline underline-offset-3"
              >
                {record.time}
              </a>
            ))}
          </span>
        </div>
        <TextArea
          id={reasonId}
          rows={2}
          value={draft.reason}
          readOnly={isReadOnly}
          onChange={(event) => onChange({ reason: event.target.value })}
        />
      </div>
    </fieldset>
  );
}
