import type { ReactNode } from 'react';
import styles from './data-table.module.css';

interface DataTableProps {
  /** 화면에는 보이지 않는 표의 이름 */
  readonly caption: string;
  readonly children: ReactNode;
}

export function DataTable({ caption, children }: DataTableProps) {
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
