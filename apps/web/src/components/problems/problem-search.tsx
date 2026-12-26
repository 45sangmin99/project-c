import { IconSearch } from '@tabler/icons-react';
import Form from 'next/form';
import { Icon } from '../ui/icon';

interface ProblemSearchProps {
  /** 지금 보고 있는 결과의 검색어. 검색하지 않았으면 빈 문자열이다. */
  readonly query: string;
}

/** 검색어를 주소에 담아 문제 목록을 다시 연다. */
export function ProblemSearch({ query }: ProblemSearchProps) {
  return (
    <Form
      key={query}
      action="/problems"
      role="search"
      className="flex items-center gap-2 rounded-[15px] border border-control-border bg-(--paper) p-1.5 ps-4 focus-within:border-(--input-focus) focus-within:shadow-(--shadow-focus) max-md:ps-3"
    >
      <label htmlFor="problem-query" className="visually-hidden">
        풀고 싶은 상황이나 문제 제목으로 검색
      </label>
      <Icon icon={IconSearch} size={21} className="text-muted" />
      <input
        id="problem-query"
        type="search"
        name="q"
        defaultValue={query}
        placeholder="예: 진료 예약이 겹쳐요"
        autoComplete="off"
        enterKeyHint="search"
        className="min-w-0 flex-1 border-0 bg-transparent font-sans text-[0.9375rem] text-ink outline-none placeholder:text-muted focus-visible:outline-none max-md:text-[0.875rem]"
        required
      />
      <button
        type="submit"
        className="label-button min-h-11 shrink-0 rounded-control bg-ink px-5 font-bold text-on-fill hover:bg-blue-hover max-md:px-3"
      >
        AI로 찾기
      </button>
    </Form>
  );
}
