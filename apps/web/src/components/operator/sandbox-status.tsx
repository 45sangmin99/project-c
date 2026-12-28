import { StatTiles } from '../ui/stat-tiles';

interface SandboxStatusProps {
  readonly runningCount: number;
  readonly startupSeconds: number;
  readonly averageMemoryGb: number;
  readonly hourlyCostUsd: number;
}

export function SandboxStatus({
  runningCount,
  startupSeconds,
  averageMemoryGb,
  hourlyCostUsd,
}: SandboxStatusProps) {
  return (
    <StatTiles
      stats={[
        {
          label: '실행 중인 작업 공간',
          value: `${runningCount.toLocaleString('ko-KR')}개`,
        },
        { label: '준비 시간', value: `${startupSeconds}초` },
        { label: '평균 메모리', value: `${averageMemoryGb}GB` },
        { label: '시간당 비용', value: `$${hourlyCostUsd.toFixed(2)}` },
      ]}
    />
  );
}
