'use client';

import { IconRotate } from '@tabler/icons-react';
import Link from 'next/link';
import type { PracticeReview } from '@/lib/practice-review';
import type { CatalogEntry } from '@/lib/practice-catalog';
import { practiceStates } from '../solver/practice-record';
import { useEffect, useState } from 'react';
import { bestPracticeRanks } from '@project-c/contracts';
import type { z } from 'zod';
import { api } from '../solver/practice/api';
import type { AttemptState } from '../attempt/attempt-status';
import { TextButton } from '../ui/button';
import { DataTable } from '../ui/data-table';
import { Icon } from '../ui/icon';
import { EmptyState } from '../ui/layout';
import { SelectMenu } from '../ui/select-menu';

const PROGRESS_OPTIONS = [
  { value: 'not-started', label: '응시 전' },
  { value: 'ongoing', label: '풀이 중' },
  { value: 'completed', label: '완료' },
] as const;

const TIME_OPTIONS = [
  { value: '60', label: '60분 이하' },
  { value: '120', label: '120분 이하' },
  { value: '180', label: '180분 이하' },
] as const;

type Progress = (typeof PROGRESS_OPTIONS)[number]['value'];
type TimeLimit = (typeof TIME_OPTIONS)[number]['value'];

const SORT_OPTIONS = [
  '등록순',
  '제한 시간 짧은 순',
  '제한 시간 긴 순',
] as const;
type Sort = (typeof SORT_OPTIONS)[number];

function compareTime(a: number | null, b: number | null, sort: Sort): number {
  if (sort === '등록순' || a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return sort === '제한 시간 짧은 순' ? a - b : b - a;
}

/** 준비부터 채점까지의 상태는 목록에서 모두 “풀이 중”으로 거른다. */
function toProgress(state: AttemptState): Progress {
  return state === 'not-started' || state === 'completed' ? state : 'ongoing';
}

type BestRanks = z.infer<typeof bestPracticeRanks>;
interface ProblemTableProps {
  readonly problems: readonly CatalogEntry[];
}

export function ProblemTable({ problems }: ProblemTableProps) {
  const [ranks, setRanks] = useState<BestRanks>({});
  const [states, setStates] = useState<Record<string, AttemptState>>({});
  useEffect(() => {
    let pending: AbortController | undefined;
    function refresh() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void api(
        '/best-ranks',
        bestPracticeRanks,
        undefined,
        undefined,
        controller.signal,
      )
        .then((data) => {
          if (!controller.signal.aborted) setRanks(data);
        })
        .catch(() => {
          if (!controller.signal.aborted) setRanks({});
        });
      void practiceStates(problems.map(({ id }) => id)).then((current) => {
        for (const { id, hasFollowUp } of problems) {
          if (!hasFollowUp && current[id] === 'submitted')
            current[id] = 'completed';
        }
        setStates(current);
      });
    }
    refresh();
    window.addEventListener('pageshow', refresh);
    return () => {
      pending?.abort();
      window.removeEventListener('pageshow', refresh);
    };
  }, [problems]);
  const [audience, setAudience] = useState<PracticeReview['audience'] | null>(
    null,
  );
  const audiences = [
    ...new Set(problems.map((problem) => problem.audience)),
  ].map((value) => ({ value, label: value }));
  const [basis, setBasis] = useState<PracticeReview['basis'] | null>(null);
  const sources = [...new Set(problems.map((problem) => problem.basis))].map(
    (value) => ({ value, label: value }),
  );
  const [job, setJob] = useState<string | null>(null);
  const jobs = [...new Set(problems.map((problem) => problem.job))].map(
    (value) => ({ value, label: value }),
  );
  const [progress, setProgress] = useState<Progress | null>(null);
  const [timeLimit, setTimeLimit] = useState<TimeLimit | null>(null);
  const [sort, setSort] = useState<Sort>('등록순');
  const hasTimed = problems.some(
    (problem) => problem.timeLimitMinutes !== null,
  );

  const hasFilter =
    audience !== null ||
    basis !== null ||
    job !== null ||
    progress !== null ||
    timeLimit !== null;
  const visibleProblems = problems
    .map((problem) => ({
      ...problem,
      state:
        ranks[problem.id] &&
        (!states[problem.id] || states[problem.id] === 'not-started')
          ? ('completed' as const)
          : (states[problem.id] ?? problem.state),
      best: ranks[problem.id],
    }))
    .filter(
      (problem) =>
        (audience === null || problem.audience === audience) &&
        (basis === null || problem.basis === basis) &&
        (job === null || job === problem.job) &&
        (progress === null || toProgress(problem.state) === progress) &&
        (timeLimit === null ||
          (problem.timeLimitMinutes !== null &&
            problem.timeLimitMinutes <= Number(timeLimit))),
    )
    .sort((a, b) => compareTime(a.timeLimitMinutes, b.timeLimitMinutes, sort));

  function resetFilters(): void {
    setAudience(null);
    setBasis(null);
    setJob(null);
    setProgress(null);
    setTimeLimit(null);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SelectMenu
          label="대상"
          options={audiences}
          value={audience}
          onChange={setAudience}
        />
        <SelectMenu label="직무" options={jobs} value={job} onChange={setJob} />
        <SelectMenu
          label="출처"
          options={sources}
          value={basis}
          onChange={setBasis}
        />
        <SelectMenu
          label="상태"
          options={PROGRESS_OPTIONS}
          value={progress}
          onChange={setProgress}
        />
        {hasTimed && (
          <SelectMenu
            label="제한 시간"
            options={TIME_OPTIONS}
            value={timeLimit}
            onChange={setTimeLimit}
          />
        )}
        {hasFilter && (
          <span className="ms-2">
            <TextButton onClick={resetFilters}>
              <Icon icon={IconRotate} size={15} />
              필터 초기화
            </TextButton>
          </span>
        )}
      </div>

      <div className="mt-5 mb-2.5 flex items-center justify-between gap-3">
        <p role="status" className="text-cell text-muted">
          총 {visibleProblems.length}문제
        </p>
        {hasTimed && (
          <select
            aria-label="정렬"
            className="label-button min-h-control-sm rounded-control border border-control-border bg-surface px-2 font-sans text-body hover:border-control-border-hover"
            value={sort}
            onChange={(event) =>
              setSort(
                SORT_OPTIONS.find((label) => label === event.target.value) ??
                  '등록순',
              )
            }
          >
            {SORT_OPTIONS.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        )}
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
                대상과 직무
              </th>
              <th scope="col" className="whitespace-nowrap">
                최고 순위
              </th>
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
  readonly problem: Omit<CatalogEntry, 'state'> & {
    readonly state: AttemptState;
    readonly best?: BestRanks[string];
  };
}

/** 링크가 행 전체를 덮어 어디를 눌러도 문제로 이동한다. */
function ProblemRow({ problem }: ProblemRowProps) {
  const { client, job, timeLimitMinutes } = problem;
  return (
    <tr className="relative hover:bg-row-hover">
      <td className="whitespace-nowrap font-semibold text-ink max-md:hidden">
        {client}
        <p className="text-caption mt-1 font-normal text-muted">
          {problem.basis}
        </p>
      </td>
      <td>
        <div className="py-2 whitespace-normal">
          <p className="text-caption mb-1 text-blue-hover md:hidden">
            {client} · {problem.audience} · {problem.basis}
          </p>
          <Link
            href={`/problems/${problem.id}`}
            className="label-row text-ink after:absolute after:inset-0"
          >
            {problem.title}
          </Link>
          <p className="text-cell mt-1 text-muted max-md:hidden">
            <span className="lg:hidden">{problem.audience} · </span>
            {problem.request}
          </p>
          {timeLimitMinutes !== null && (
            <p className="text-caption mt-1 text-muted">
              제한 시간 {timeLimitMinutes}분
              {problem.publication?.workspace && ' · 개인 실습'}
              {problem.publication?.ratingCount
                ? ` · ${problem.publication.number}판 평점 ${problem.publication.averageRating} (${problem.publication.ratingCount}개)`
                : null}
            </p>
          )}
        </div>
      </td>
      <td className="max-lg:hidden">
        {problem.audience}
        <p className="text-caption mt-1 text-muted">{job}</p>
      </td>
      <td className="whitespace-nowrap text-center tabular-nums">
        {problem.best ? (
          <span
            aria-label={`${problem.best.participants}명 중 ${problem.best.rank}등`}
          >
            <strong className="font-semibold text-ink">
              {problem.best.rank.toLocaleString('ko-KR')}등
            </strong>
            <span className="text-caption text-muted">
              {' '}
              / {problem.best.participants.toLocaleString('ko-KR')}명
            </span>
          </span>
        ) : (
          <span className="text-muted" aria-label="순위 없음">
            —
          </span>
        )}
      </td>
    </tr>
  );
}
