'use client';

import { IconCircleCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { ButtonLink } from '../ui/button';
import { Chip } from '../ui/chip';
import { DataTable } from '../ui/data-table';
import { EmptyState } from '../ui/layout';
import { Tabs } from '../ui/tabs';
import { countDone, listCriteria } from './grading';
import { useGradingStore, type GradingEntry } from './grading-store';

type SubmissionFilter = 'remaining' | 'submitted';

/** 응시자의 신원과 다른 점수를 보여 주지 않고, 내가 얼마나 채웠는지만 알려 준다. */
export function GradingTable() {
  const { entries } = useGradingStore();
  const [filter, setFilter] = useState<SubmissionFilter>('remaining');
  const submitted = entries.filter(({ state }) => state.isSubmitted);
  const remaining = entries.filter(({ state }) => !state.isSubmitted);
  const visible = filter === 'submitted' ? submitted : remaining;

  return (
    <>
      <div className="mb-3.5">
        <Tabs
          label="제출물의 종류"
          variant="chips"
          options={[
            {
              value: 'remaining',
              label: '채점할 제출물',
              count: remaining.length,
            },
            { value: 'submitted', label: '제출함', count: submitted.length },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      {visible.length === 0 ? (
        <EmptyState
          title={
            filter === 'remaining'
              ? '모든 제출물을 채점했어요'
              : '제출한 채점이 없어요'
          }
          description={
            filter === 'remaining'
              ? '새 제출물이 배정되면 여기에 나옵니다.'
              : '채점을 제출하면 여기에 나옵니다.'
          }
        />
      ) : (
        <DataTable
          caption={
            filter === 'remaining' ? '채점할 제출물' : '채점을 제출한 제출물'
          }
        >
          <thead>
            <tr>
              <th scope="col">제출물</th>
              <th scope="col" className="w-full max-md:hidden">
                문제
              </th>
              <th scope="col" className="max-md:hidden">
                진행 정도
              </th>
              <th scope="col">
                <span className="visually-hidden">할 일</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((entry) => (
              <GradingRow key={entry.submission.id} entry={entry} />
            ))}
          </tbody>
        </DataTable>
      )}
    </>
  );
}

interface GradingRowProps {
  readonly entry: GradingEntry;
}

function GradingRow({ entry: { submission, state } }: GradingRowProps) {
  const { id, problem } = submission;
  const criteria = listCriteria(submission);
  const doneCount = countDone(criteria, state.draft);
  const hasStarted = Object.keys(state.draft).length > 0;
  const progress = state.isSubmitted ? (
    <Chip icon={IconCircleCheck} tone="done">
      제출함
    </Chip>
  ) : (
    <span className="text-cell tabular-nums">
      항목 {criteria.length}개 중 {doneCount}개
    </span>
  );
  let action = '채점하기';
  if (state.isSubmitted) {
    action = '채점 보기';
  } else if (hasStarted) {
    action = '이어서 채점하기';
  }

  return (
    <tr className="hover:bg-row-hover">
      <td>
        <span className="label-row whitespace-nowrap text-ink">
          제출물 {id}
        </span>
        {/* 좁은 화면에서는 가운데 두 열을 감추고 번호 아래에 보여 준다. */}
        <div className="mt-1 grid justify-items-start gap-1 md:hidden">
          <span className="text-caption">{problem.title}</span>
          {progress}
        </div>
      </td>
      <td className="max-md:hidden">
        <span className="whitespace-normal">{problem.title}</span>
      </td>
      <td className="max-md:hidden">
        <div className="grid w-40 gap-1.5">
          {progress}
          {!state.isSubmitted && (
            <progress
              value={doneCount}
              max={criteria.length}
              aria-hidden="true"
            />
          )}
        </div>
      </td>
      <td className="text-end">
        <ButtonLink
          size="small"
          variant={hasStarted && !state.isSubmitted ? 'subtle' : 'secondary'}
          href={`/operator/grading/${id}`}
          aria-label={`제출물 ${id} ${action}`}
        >
          {action}
        </ButtonLink>
      </td>
    </tr>
  );
}
