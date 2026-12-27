'use client';

import { IconRotate } from '@tabler/icons-react';
import Link from 'next/link';
import type { CatalogEntry } from '@/lib/practice-catalog';
import { getPracticeState } from '../solver/practice-record';
import { useEffect, useState } from 'react';
import { AttemptStatus, type AttemptState } from '../attempt/attempt-status';
import { TextButton, TextLink } from '../ui/button';
import { FeaturedProblem } from './featured-problem';
import { PausedProblem } from './paused-problem';
import { DataTable } from '../ui/data-table';
import { Icon } from '../ui/icon';
import { EmptyState, MetaLine } from '../ui/layout';
import { SelectMenu } from '../ui/select-menu';
import { DIFFICULTIES, type Difficulty, type ProblemSummary } from './problem';

const PROGRESS_OPTIONS = [
  { value: 'not-started', label: '응시 전' },
  { value: 'ongoing', label: '풀이 중' },
  { value: 'completed', label: '완료' },
] as const;

const DIFFICULTY_OPTIONS = DIFFICULTIES.map((value) => ({
  value,
  label: value,
}));

const TIME_OPTIONS = [
  { value: '60', label: '60분 이하' },
  { value: '120', label: '120분 이하' },
  { value: '180', label: '180분 이하' },
] as const;

type Progress = (typeof PROGRESS_OPTIONS)[number]['value'];
type TimeLimit = (typeof TIME_OPTIONS)[number]['value'];

interface SortOption {
  readonly label: string;
  readonly compare: (a: ProblemSummary, b: ProblemSummary) => number;
}

const DEFAULT_SORT: SortOption = { label: '등록순', compare: () => 0 };

const SORT_OPTIONS: readonly SortOption[] = [
  DEFAULT_SORT,
  {
    label: '쉬운 순',
    compare: (a, b) => rankDifficulty(a) - rankDifficulty(b),
  },
  {
    label: '어려운 순',
    compare: (a, b) => rankDifficulty(b) - rankDifficulty(a),
  },
  {
    label: '제한 시간 짧은 순',
    compare: (a, b) => a.timeLimitMinutes - b.timeLimitMinutes,
  },
  {
    label: '제한 시간 긴 순',
    compare: (a, b) => b.timeLimitMinutes - a.timeLimitMinutes,
  },
];

function rankDifficulty(problem: ProblemSummary): number {
  return DIFFICULTIES.indexOf(problem.difficulty);
}

/** 준비부터 채점까지의 상태는 목록에서 모두 “풀이 중”으로 거른다. */
function toProgress(state: AttemptState): Progress {
  return state === 'not-started' || state === 'completed' ? state : 'ongoing';
}

interface ProblemTableProps {
  readonly problems: readonly CatalogEntry[];
  readonly query: string;
}

export function ProblemTable({ problems, query }: ProblemTableProps) {
  const [states, setStates] = useState<Record<string, AttemptState>>({});
  useEffect(() => {
    function refresh() {
      setStates(
        Object.fromEntries(
          problems.map(({ id }) => [id, getPracticeState(id)]),
        ),
      );
    }
    refresh();
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, [problems]);
  const [job, setJob] = useState<string | null>(null);
  const jobs = [...new Set(problems.map((problem) => problem.job))].map(
    (value) => ({ value, label: value }),
  );
  const [progress, setProgress] = useState<Progress | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [timeLimit, setTimeLimit] = useState<TimeLimit | null>(null);
  const [sort, setSort] = useState(DEFAULT_SORT);

  const hasFilter =
    job !== null ||
    progress !== null ||
    difficulty !== null ||
    timeLimit !== null;
  const featured = problems.find(
    ({ id }) => !states[id] || states[id] === 'not-started',
  );
  const resume = problems.find(
    ({ id }) =>
      states[id] === 'in-progress' ||
      states[id] === 'paused' ||
      states[id] === 'submitted',
  );
  const visibleProblems = problems
    .map((problem) => ({
      ...problem,
      state: states[problem.id] ?? problem.state,
    }))
    .filter(
      (problem) =>
        (job === null || job === problem.job) &&
        (progress === null || toProgress(problem.state) === progress) &&
        (difficulty === null || problem.difficulty === difficulty) &&
        (timeLimit === null || problem.timeLimitMinutes <= Number(timeLimit)),
    )
    .sort(sort.compare);

  function resetFilters(): void {
    setJob(null);
    setProgress(null);
    setDifficulty(null);
    setTimeLimit(null);
  }

  return (
    <>
      {!query && (featured || resume) && (
        <div className="mb-12 flex gap-5 max-lg:flex-col max-md:mb-9 max-md:gap-4">
          {featured && <FeaturedProblem problem={featured} />}
          {resume && (
            <PausedProblem problem={resume} state={states[resume.id]} />
          )}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
          <h2 id="problems-title" className="title-page max-md:title-dialog">
            {query ? `‘${query}’ 검색 결과` : '전체 문제'}
          </h2>
          <span
            role="status"
            className="text-base font-semibold tabular-nums text-blue-hover"
          >
            {visibleProblems.length}
            <span className="visually-hidden">문제</span>
          </span>
          {query && <TextLink href="/problems">전체 문제 보기</TextLink>}
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:gap-1.5">
          <SelectMenu
            label="직무"
            options={jobs}
            value={job}
            onChange={setJob}
          />
          <SelectMenu
            label="상태"
            options={PROGRESS_OPTIONS}
            value={progress}
            onChange={setProgress}
          />
          <SelectMenu
            label="난이도"
            options={DIFFICULTY_OPTIONS}
            value={difficulty}
            onChange={setDifficulty}
          />
          <SelectMenu
            label="제한 시간"
            options={TIME_OPTIONS}
            value={timeLimit}
            onChange={setTimeLimit}
          />
          {hasFilter && (
            <span className="ms-2">
              <TextButton onClick={resetFilters}>
                <Icon icon={IconRotate} size={15} />
                필터 초기화
              </TextButton>
            </span>
          )}
          <select
            aria-label="정렬"
            className="label-button min-h-(--control-filter) max-w-full rounded-control border border-control-border bg-surface px-3 font-sans text-body hover:border-control-border-hover max-md:ms-auto"
            value={sort.label}
            onChange={(event) =>
              setSort(
                SORT_OPTIONS.find(
                  ({ label }) => label === event.target.value,
                ) ?? DEFAULT_SORT,
              )
            }
          >
            {SORT_OPTIONS.map(({ label }) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      {visibleProblems.length === 0 ? (
        <EmptyState
          title="조건에 맞는 문제가 없어요"
          description="필터를 바꾸거나 초기화해 보세요."
        />
      ) : (
        <DataTable caption="문제 목록">
          <thead>
            <tr>
              <th scope="col" className="max-md:hidden">
                출제처
              </th>
              <th scope="col" className="w-full">
                문제
              </th>
              <th scope="col" className="max-lg:hidden">
                직무
              </th>
              <th scope="col" className="max-md:hidden">
                난이도
              </th>
              <th scope="col" className="max-md:hidden">
                연습 시간
              </th>
              <th scope="col">상태</th>
            </tr>
          </thead>
          <tbody>
            {visibleProblems.map((problem) => (
              <ProblemRow key={problem.id} problem={problem} />
            ))}
          </tbody>
        </DataTable>
      )}
    </>
  );
}

interface ProblemRowProps {
  readonly problem: ProblemSummary & { readonly job: string };
}

/** 링크가 행 전체를 덮어 어디를 눌러도 문제로 이동한다. */
function ProblemRow({ problem }: ProblemRowProps) {
  const { client, job, difficulty, timeLimitMinutes } = problem;
  return (
    <tr className="group relative hover:bg-row-hover focus-within:bg-row-hover">
      <td className="whitespace-nowrap font-semibold text-ink max-md:hidden">
        {client}
      </td>
      <td>
        <div className="py-2 whitespace-normal">
          <p className="text-caption mb-1 text-blue-hover md:hidden">
            {client}
          </p>
          <Link
            href={`/problems/${problem.id}`}
            className="label-row text-ink after:absolute after:inset-0 group-hover:text-blue-hover"
          >
            {problem.title}
          </Link>
          <p className="text-cell mt-1 text-muted max-md:hidden">
            {problem.request}
          </p>
          <div className="mt-1 md:hidden">
            <MetaLine>
              <span>{difficulty}</span>
              <span>{timeLimitMinutes}분</span>
            </MetaLine>
          </div>
        </div>
      </td>
      <td className="max-lg:hidden whitespace-nowrap">{job}</td>
      <td className="max-md:hidden">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="flex h-3.5 items-end gap-0.5">
            {DIFFICULTIES.map((level, index) => (
              <span
                key={level}
                className={`w-1 rounded-small ${index <= rankDifficulty(problem) ? 'bg-blue' : 'bg-divider'}`}
                style={{ height: 6 + 4 * index }}
              />
            ))}
          </span>
          {difficulty}
        </span>
      </td>
      <td className="tabular-nums max-md:hidden">{timeLimitMinutes}분</td>
      <td>
        <AttemptStatus state={problem.state} />
      </td>
    </tr>
  );
}
