import type { ReactNode } from 'react';
import styles from './list-row.module.css';

interface ListRowProps {
  readonly title: string;
  /** 가운뎃점으로 이어 적는다. */
  readonly details: readonly string[];
  /** 상태 표시와 버튼 */
  readonly children: ReactNode;
}

export function ListRow({ title, details, children }: ListRowProps) {
  return (
    <div className={styles.row}>
      <span className={styles.text}>
        <strong>{title}</strong>
        <small>{details.join(' · ')}</small>
      </span>
      <div className={styles.side}>{children}</div>
    </div>
  );
}
