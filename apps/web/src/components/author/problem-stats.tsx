import type { ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';

interface ProblemStatsProps {
  readonly attemptCount: number;
  /** 어떤 풀이를 센 수인지 */
  readonly attemptNote: string;
  /** 아래 값은 응시 수가 적어 계산할 수 없으면 null이다. */
  readonly completedCount: number | null;
  readonly averageRating: number | null;
  readonly discrimination: number | null;
  readonly gradingStability: number | null;
}

interface Figure {
  readonly name: string;
  readonly value: ReactNode;
  readonly description: string;
}

/** 좋은 문제인지 하나로 합친 점수는 만들지 않는다. */
export function ProblemStats({
  attemptCount,
  attemptNote,
  completedCount,
  averageRating,
  discrimination,
  gradingStability,
}: ProblemStatsProps) {
  const figures: readonly Figure[] = [
    {
      name: '풀이 수',
      value: attemptCount.toLocaleString('ko-KR'),
      description: attemptNote,
    },
    {
      name: '완주율',
      value:
        completedCount !== null &&
        `${Math.round((completedCount / attemptCount) * 100)}%`,
      description: `${attemptCount}번 중 ${completedCount}번은 제출까지 마쳤습니다.`,
    },
    {
      name: '응시자 평가',
      value: averageRating !== null && (
        <>
          {averageRating}
          <span className="text-[1.0625rem] font-medium tracking-[-0.02em] text-body">
            {' '}
            / 5
          </span>
        </>
      ),
      description: '실무와 비슷하다고 느꼈는지 응시자가 매긴 평균입니다.',
    },
    {
      name: '변별력',
      value: discrimination !== null && `${discrimination}%`,
      description: '다른 문제에서 잘한 사람이 이 문제도 잘 푼 정도입니다.',
    },
    {
      name: '채점 안정성',
      value: gradingStability !== null && `${gradingStability}%`,
      description: '같은 제출물을 다시 채점했을 때 점수가 비슷한 정도입니다.',
    },
  ];
  const known = figures.filter(({ value }) => value !== false);
  const missing = figures.filter(({ value }) => value === false);
  return (
    <dl className="-mt-3 max-lg:mt-0">
      {known.map(({ name, value, description }) => (
        <FigureRow
          key={name}
          name={name}
          description={description}
          hasDivider
          value={
            <span className="text-[1.875rem] leading-[1.1] font-[740] tracking-[-0.045em] text-ink tabular-nums">
              {value}
            </span>
          }
        />
      ))}
      {missing.length > 0 && (
        <FigureRow
          name={missing.map(({ name }) => name).join(', ')}
          description="응시가 더 쌓이면 계산합니다."
          value={<span className="font-semibold">데이터 부족</span>}
        />
      )}
    </dl>
  );
}

interface FigureRowProps {
  readonly name: string;
  readonly value: ReactNode;
  readonly description: string;
  readonly hasDivider?: boolean;
}

function FigureRow({
  name,
  value,
  description,
  hasDivider = false,
}: FigureRowProps) {
  return (
    <div
      className={joinClassNames(
        'grid grid-cols-[128px_minmax(0,1fr)] gap-x-5 max-md:grid-cols-[92px_minmax(0,1fr)] max-md:gap-x-3',
        hasDivider ? 'items-center border-b border-line-row py-3' : 'py-4',
      )}
    >
      <dt
        className={joinClassNames(
          'text-base col-start-2',
          hasDivider ? 'font-[660] text-ink' : 'font-medium',
        )}
      >
        {name}
      </dt>
      <dd
        className={joinClassNames(
          'col-start-1 row-start-1 whitespace-nowrap',
          hasDivider && 'row-span-2',
        )}
      >
        {value}
      </dd>
      <dd className="text-cell col-start-2 leading-[1.65]">{description}</dd>
    </div>
  );
}
