import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { Icon } from './icon';
import styles from './pagination.module.css';

interface PaginationProps {
  readonly page: number;
  readonly pageCount: number;
  readonly onChange: (page: number) => void;
}

/** 한 쪽뿐이면 아무것도 보여 주지 않는다. */
export function Pagination({ page, pageCount, onChange }: PaginationProps) {
  if (pageCount < 2) {
    return null;
  }
  return (
    <nav className={styles.pages} aria-label="페이지">
      <button
        type="button"
        aria-label="이전 페이지"
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
      >
        <Icon icon={IconChevronLeft} />
      </button>
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((number) => (
        <button
          key={number}
          type="button"
          aria-current={number === page ? 'page' : undefined}
          onClick={() => onChange(number)}
        >
          {number}
        </button>
      ))}
      <button
        type="button"
        aria-label="다음 페이지"
        disabled={page === pageCount}
        onClick={() => onChange(page + 1)}
      >
        <Icon icon={IconChevronRight} />
      </button>
    </nav>
  );
}
