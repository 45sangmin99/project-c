import { IconSearch } from '@tabler/icons-react';
import Form from 'next/form';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';

interface ProblemSearchProps {
  readonly query: string;
}

export function ProblemSearch({ query }: ProblemSearchProps) {
  return (
    <Form
      key={query}
      action="/problems"
      role="search"
      className="w-full max-w-[410px] max-md:max-w-none"
    >
      <label htmlFor="problem-query" className="visually-hidden">
        기업명, 직무, 문제 검색
      </label>
      <div className="flex gap-2">
        <TextInput
          id="problem-query"
          type="search"
          name="q"
          defaultValue={query}
          placeholder="기업명, 직무, 문제 검색"
          autoComplete="off"
          enterKeyHint="search"
          required
        />
        <Button type="submit" size="large" variant="primary">
          <Icon icon={IconSearch} size={17} />
          검색
        </Button>
      </div>
    </Form>
  );
}
