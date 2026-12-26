import { IconSearch } from '@tabler/icons-react';
import Form from 'next/form';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';

interface ProblemSearchProps {
  /** 지금 보고 있는 결과의 검색어. 검색하지 않았으면 빈 문자열이다. */
  readonly query: string;
}

/** 검색어를 주소에 담아 문제 목록을 다시 연다. */
export function ProblemSearch({ query }: ProblemSearchProps) {
  return (
    <Form key={query} action="/problems" role="search">
      <label htmlFor="problem-query" className="label-head mb-[7px] block">
        풀고 싶은 상황을 적으면 AI가 맞는 문제를 찾아 드립니다
      </label>
      <div className="flex gap-2">
        <TextInput
          id="problem-query"
          type="search"
          name="q"
          defaultValue={query}
          placeholder="예: 예약이 자꾸 겹치는 가게"
          autoComplete="off"
          enterKeyHint="search"
          required
        />
        <Button type="submit" size="large">
          <Icon icon={IconSearch} size={17} />
          AI로 찾기
        </Button>
      </div>
    </Form>
  );
}
