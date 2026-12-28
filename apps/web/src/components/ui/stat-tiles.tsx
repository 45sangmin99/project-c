import { joinClassNames } from '@/lib/class-names';
import styles from './stat-tiles.module.css';

export interface Stat {
  readonly label: string;
  /** 단위를 붙인 값. 응시 수가 적어 계산할 수 없으면 null이다. */
  readonly value: string | null;
}

interface StatTilesProps {
  readonly stats: readonly Stat[];
}

export function StatTiles({ stats }: StatTilesProps) {
  return (
    <dl className={styles.tiles}>
      {stats.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd
            className={joinClassNames(
              'number-stat',
              value === null && styles.missing,
            )}
          >
            {value ?? '데이터 부족'}
          </dd>
        </div>
      ))}
    </dl>
  );
}
