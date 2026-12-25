import { StatTiles } from '../ui/stat-tiles';

interface ProblemStatsProps {
  readonly attemptCount: number;
  /** 아래 값은 응시 수가 적어 계산할 수 없으면 null이다. */
  readonly completionRate: number | null;
  readonly averageRating: number | null;
  readonly discrimination: number | null;
  readonly gradingStability: number | null;
}

function formatPercent(value: number | null): string | null {
  return value === null ? null : `${value}%`;
}

/** 좋은 문제인지 하나로 합친 점수는 만들지 않는다. */
export function ProblemStats({
  attemptCount,
  completionRate,
  averageRating,
  discrimination,
  gradingStability,
}: ProblemStatsProps) {
  return (
    <StatTiles
      stats={[
        { label: '풀이 수', value: attemptCount.toLocaleString('ko-KR') },
        { label: '완주율', value: formatPercent(completionRate) },
        {
          label: '응시자 평가',
          value: averageRating === null ? null : `${averageRating} / 5`,
        },
        { label: '변별력', value: formatPercent(discrimination) },
        { label: '채점 안정성', value: formatPercent(gradingStability) },
      ]}
    />
  );
}
