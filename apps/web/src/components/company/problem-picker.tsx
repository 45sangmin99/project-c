'use client';

import { useState } from 'react';
import type { CatalogEntry } from '@/lib/practice-catalog';
import { TextButton } from '../ui/button';
import { SearchBox } from '../ui/search-box';
import { FieldError } from './field-error';

/** 처음에 보여 주는 문제의 수 */
const PREVIEW_COUNT = 4;

function searchProblems(
  problems: readonly CatalogEntry[],
  query: string,
): readonly CatalogEntry[] {
  const words = query.split(/\s+/).filter(Boolean);
  return problems.filter(({ title, request, client }) =>
    words.every((word) => `${title} ${request} ${client}`.includes(word)),
  );
}

interface ProblemPickerProps {
  /** 빠졌을 때 초점을 옮길 요소의 id */
  readonly id: string;
  readonly problems: readonly CatalogEntry[];
  /** 고른 문제의 id. 아직 고르지 않았으면 null이다. */
  readonly value: string | null;
  readonly error?: string;
  readonly onChange: (problemId: string) => void;
}

export function ProblemPicker({
  id,
  problems,
  value,
  error,
  onChange,
}: ProblemPickerProps) {
  const [query, setQuery] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  // 이어서 만들 때 전에 고른 문제가 접힌 목록에 가려지지 않게 맨 앞에 둔다.
  const [firstId] = useState(value);

  const isSearching = query.trim() !== '';
  const matches = isSearching
    ? searchProblems(problems, query)
    : problems.toSorted(
        (a, b) => Number(b.id === firstId) - Number(a.id === firstId),
      );
  const visibleProblems =
    isSearching || isExpanded
      ? matches
      : matches.filter(
          (problem, index) => index < PREVIEW_COUNT || problem.id === value,
        );
  const hiddenCount = matches.length - visibleProblems.length;

  return (
    <section aria-labelledby={`${id}-title`}>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
        <h2 id={`${id}-title`} className="title-studio">
          문제
        </h2>
        <div className="w-[250px] max-md:w-full">
          <SearchBox
            label="상황이나 직군으로 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <fieldset
        id={id}
        tabIndex={-1}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-error`}
        className="border-t border-ink"
      >
        {visibleProblems.map((problem) => (
          <ProblemOption
            key={problem.id}
            problem={problem}
            isSelected={problem.id === value}
            onSelect={() => onChange(problem.id)}
          />
        ))}
      </fieldset>
      <p role="status" className="empty:hidden">
        {isSearching && matches.length === 0 && (
          <span className="block border-b border-line-row px-3.5 py-6 text-center">
            ‘{query.trim()}’에 맞는 문제가 없어요. 다른 말로 찾아 보세요.
          </span>
        )}
      </p>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      {hiddenCount > 0 && (
        <div className="mt-3">
          <TextButton onClick={() => setIsExpanded(true)}>
            문제 {hiddenCount}개 더 보기
          </TextButton>
        </div>
      )}
      <p className="text-chat mt-3 text-muted">
        지원자 모두가 같은 문제를 풉니다.
      </p>
    </section>
  );
}

interface ProblemOptionProps {
  readonly problem: CatalogEntry;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
}

function ProblemOption({ problem, isSelected, onSelect }: ProblemOptionProps) {
  return (
    <label className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-line-row px-3.5 py-[13px] hover:bg-row-hover has-checked:bg-blue-selected">
      <input
        type="radio"
        name="problem"
        value={problem.id}
        checked={isSelected}
        className="m-0! size-[18px]!"
        onChange={onSelect}
      />
      <span className="min-w-0">
        <strong
          className={
            isSelected
              ? 'label-row block font-[690]! text-blue-hover'
              : 'label-row block text-(--row-ink)'
          }
        >
          {problem.title}
        </strong>
        <span className="text-cell">
          “{problem.request}” {problem.client}
        </span>
      </span>
      <span className="text-cell text-end whitespace-nowrap">
        {problem.audience}
        {problem.timeLimitMinutes !== null && (
          <>
            <br />
            {problem.timeLimitMinutes}분
          </>
        )}
      </span>
    </label>
  );
}
