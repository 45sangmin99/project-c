import { IconArrowDown, IconBookmark, IconLock } from '@tabler/icons-react';
import { Fragment } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { Skill } from '../report/skills';
import { Icon } from '../ui/icon';
import {
  createEvidenceId,
  getCriterionDraft,
  isCriterionDone,
  isEvidenceRecord,
  type EvidenceRecord,
  type GradingCriterion,
  type GradingDraft,
  type SkillWork,
} from './grading';

interface GradingEvidenceProps {
  readonly skill: Skill;
  readonly work: SkillWork;
  readonly draft: GradingDraft;
  /** 근거를 짙게 표시할 항목 */
  readonly activeCriterionId: string | null;
  readonly isReadOnly: boolean;
  readonly onToggle: (criterionId: string, recordId: string) => void;
}

/** 채점을 마치지 않은 역량에서 마지막으로 근거를 고른 기록 */
function findLastReadId(
  { items, criteria }: SkillWork,
  draft: GradingDraft,
): string | undefined {
  if (criteria.every((criterion) => isCriterionDone(criterion, draft))) {
    return undefined;
  }
  return items
    .filter(isEvidenceRecord)
    .findLast(({ id }) =>
      criteria.some((criterion) =>
        getCriterionDraft(draft, criterion.id).recordIds.includes(id),
      ),
    )?.id;
}

export function GradingEvidence({
  skill,
  work,
  draft,
  activeCriterionId,
  isReadOnly,
  onToggle,
}: GradingEvidenceProps) {
  const lastReadId = findLastReadId(work, draft);
  return (
    <section
      aria-label={`${skill}의 근거`}
      className="ms-auto w-full max-w-[774px] pt-[26px] pe-[34px] pb-14 ps-7 max-lg:max-w-none max-lg:px-2.5 max-lg:pt-[22px] max-lg:pb-8 max-md:px-1.5 max-md:pt-5 max-md:pb-7"
    >
      <div className="flex items-end justify-between gap-4 border-b border-ink px-3 pb-3">
        <div>
          <h2 className="title-part">{work.title}</h2>
          <p className="text-caption mt-0.5">{work.scope}</p>
          <a
            href="#grading-form"
            className="label-button inline-flex min-h-8 items-center gap-1 text-blue-hover underline underline-offset-3 lg:hidden"
          >
            점수 입력으로 이동
            <Icon icon={IconArrowDown} size={15} />
          </a>
        </div>
        <span className="text-caption shrink-0">근거로 쓸 항목</span>
      </div>
      <ol>
        {work.items.map((item) =>
          isEvidenceRecord(item) ? (
            <Fragment key={item.id}>
              <RecordRow
                record={item}
                criteria={work.criteria}
                draft={draft}
                activeCriterionId={activeCriterionId}
                isReadOnly={isReadOnly}
                onToggle={(criterionId) => onToggle(criterionId, item.id)}
              />
              {item.id === lastReadId && (
                <li className="text-caption flex items-center gap-2 border-t-2 border-blue-hover px-3 py-[5px] font-semibold text-blue-hover">
                  <Icon icon={IconBookmark} size={15} />
                  여기까지 읽음
                </li>
              )}
            </Fragment>
          ) : (
            <li
              key={item.time}
              className={joinClassNames(
                'text-caption grid grid-cols-[62px_minmax(0,1fr)] gap-3.5 border-t border-line-row px-3 py-[7px] text-(--cell-ink) first:border-t-0',
                item.type === 'skipped' && 'bg-soft',
              )}
            >
              <span className="tabular-nums">{item.time}</span>
              {item.type === 'skipped' ? (
                <span>{item.text}</span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <Icon icon={IconLock} size={14} />
                  제출
                </span>
              )}
            </li>
          ),
        )}
      </ol>
    </section>
  );
}

interface RecordRowProps {
  readonly record: EvidenceRecord;
  readonly criteria: readonly GradingCriterion[];
  readonly draft: GradingDraft;
  readonly activeCriterionId: string | null;
  readonly isReadOnly: boolean;
  readonly onToggle: (criterionId: string) => void;
}

function RecordRow({
  record,
  criteria,
  draft,
  activeCriterionId,
  isReadOnly,
  onToggle,
}: RecordRowProps) {
  const pickedIds = criteria
    .map(({ id }) => id)
    .filter((id) => getCriterionDraft(draft, id).recordIds.includes(record.id));
  return (
    <li
      id={createEvidenceId(record.id)}
      className={joinClassNames(
        'grid scroll-mt-[76px] grid-cols-[62px_minmax(0,1fr)_auto] items-start gap-x-3.5 border-t border-line-row px-3 pt-[15px] pb-4 first:border-t-0 max-md:scroll-mt-[120px] max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-y-1.5',
        activeCriterionId !== null &&
          pickedIds.includes(activeCriterionId) &&
          'bg-blue-selected',
      )}
    >
      <span className="label-button leading-6 text-ink tabular-nums">
        {record.time}
      </span>
      <div className="min-w-0 max-md:col-span-full max-md:row-start-2">
        <RecordText record={record} />
      </div>
      <div className="flex gap-1">
        {criteria.map(({ id, name }, index) => {
          const isPicked = pickedIds.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isPicked}
              aria-label={`${record.time} 기록을 ${index + 1}번 ${name}의 근거로 쓰기`}
              disabled={isReadOnly}
              className={joinClassNames(
                'text-caption size-[30px] rounded-control border leading-none tabular-nums enabled:hover:border-blue disabled:opacity-100 max-md:h-[34px] max-md:w-9',
                !isPicked &&
                  'border-control-border bg-surface font-medium text-body',
                isPicked &&
                  id === activeCriterionId &&
                  'border-blue-hover bg-blue-hover font-bold text-on-fill',
                isPicked &&
                  id !== activeCriterionId &&
                  'border-(--filter-on-border) bg-(--type-on-bg) font-bold text-blue-hover',
              )}
              onClick={() => onToggle(id)}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </li>
  );
}

interface RecordTextProps {
  readonly record: EvidenceRecord;
}

function RecordText({ record }: RecordTextProps) {
  switch (record.type) {
    case 'action':
      return (
        <>
          {record.kind !== null && (
            <p className="text-caption leading-6">{record.kind}</p>
          )}
          {record.isCode ? (
            <p className="font-mono text-[0.875rem] leading-6 tracking-normal text-ink">
              {record.text}
            </p>
          ) : (
            <p className="text-[0.96875rem] leading-[1.72] text-ink">
              {record.text}
            </p>
          )}
          <p className="text-caption mt-1 text-(--cell-ink)">{record.result}</p>
        </>
      );
    case 'answer':
      return (
        <>
          <p className="text-caption leading-6">{record.kind}</p>
          <p className="label-field text-ink">{record.question}</p>
          <p className="mt-1.5 text-[0.96875rem] leading-[1.72] text-ink">
            {record.answer}
          </p>
        </>
      );
    case 'chat':
      return (
        <>
          <p className="text-[0.96875rem] leading-6 font-semibold text-ink">
            {record.question}
          </p>
          <p className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-2.5 leading-[1.7]">
            <span className="text-caption leading-[25px] text-(--cell-ink)">
              고객
            </span>
            <span className="text-ink">{record.reply}</span>
          </p>
        </>
      );
    default:
      throw new Error(`처리하지 않은 기록: ${record satisfies never}`);
  }
}
