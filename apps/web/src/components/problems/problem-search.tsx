import { IconCornerDownLeft, IconSearch } from '@tabler/icons-react';
import Form from 'next/form';
import { Icon } from '../ui/icon';
import styles from './problem-list.module.css';

/** 검색어를 주소에 담아 목록과 검색 결과를 오갈 수 있게 한다. */
export function ProblemSearch({
  query,
  group,
}: {
  readonly query: string;
  readonly group: 'company' | 'sphinx';
}) {
  return (
    <Form
      key={query}
      action="/problems"
      role="search"
      className={styles.search}
    >
      {group === 'sphinx' && <input type="hidden" name="group" value={group} />}
      <Icon icon={IconSearch} size={21} />
      <input
        type="search"
        name="q"
        aria-label="출제처, 직무, 문제 검색"
        defaultValue={query}
        placeholder="출제처, 직무, 문제 검색"
        autoComplete="off"
        enterKeyHint="search"
      />
      <button type="submit">
        검색 <Icon icon={IconCornerDownLeft} size={15} />
      </button>
    </Form>
  );
}
