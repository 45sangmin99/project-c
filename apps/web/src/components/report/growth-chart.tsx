import { IconInfoCircle } from '@tabler/icons-react';
import { withSubjectParticle, withTopicParticle } from '@/lib/particle';
import { Icon } from '../ui/icon';
import type { PastAttempt } from './growth-history';
import { SKILLS, type Skill, type SkillScores } from './skills';

const SCALE_STEP = 20;
const MAX_SCALE_START = 40;
const MAX_SCORE = 100;

type MarkKind = 'latest' | 'previous' | 'outdated';

interface GrowthChartProps {
  readonly latest: PastAttempt;
  /** 같은 채점 기준으로 채점한 바로 앞의 응시 */
  readonly previous: PastAttempt | null;
  /** 이전 기준으로 채점해 변화에 넣지 않는 응시 */
  readonly outdated: PastAttempt | null;
}

/** 역량마다 점이 옮겨 간 거리로 변화를 보여 준다. 채점 기준이 다른 점수는 선으로 잇지 않는다. */
export function GrowthChart({ latest, previous, outdated }: GrowthChartProps) {
  const attempts = [outdated, previous, latest].filter(
    (attempt) => attempt !== null,
  );
  const lowest = Math.min(
    ...attempts.flatMap(({ scores }) => SKILLS.map((skill) => scores[skill])),
  );
  const scaleStart = Math.min(
    MAX_SCALE_START,
    Math.floor(lowest / SCALE_STEP) * SCALE_STEP,
  );
  const ticks: number[] = [];
  for (let tick = scaleStart; tick <= MAX_SCORE; tick += SCALE_STEP) {
    ticks.push(tick);
  }

  function getPosition(score: number): string {
    return `${((score - scaleStart) / (MAX_SCORE - scaleStart)) * 100}%`;
  }

  return (
    <section aria-labelledby="growth-title">
      <h2
        id="growth-title"
        className="text-[1.6875rem] leading-[1.35] font-[750] tracking-[-0.04em] max-md:text-[1.4375rem]"
      >
        {describeGrowth(latest.scores, previous?.scores ?? null)}
      </h2>
      <p className="text-reading mt-2">
        {summarizeSkills(latest.scores, previous?.scores ?? null)}
      </p>
      <ul className="text-cell mt-[18px] flex flex-wrap gap-x-[26px] gap-y-2">
        {outdated && (
          <Legend kind="outdated" attempt={outdated} note="이전 채점 기준" />
        )}
        {previous && <Legend kind="previous" attempt={previous} />}
        <Legend kind="latest" attempt={latest} />
      </ul>
      {/* 좁은 화면에서는 표의 머리글 대신 눈금만 위에 한 번 보여 준다. */}
      <div aria-hidden="true" className="mt-5 hidden px-2.5 max-md:block">
        <Scale ticks={ticks} getPosition={getPosition} />
      </div>
      <table className="mt-[26px] w-full table-fixed border-collapse border-b border-line max-md:mt-1 max-md:block">
        <caption className="visually-hidden">역량별 점수의 변화</caption>
        <thead className="max-md:hidden">
          <tr className="label-head align-bottom text-(--head-ink) *:pb-2.5 *:text-end">
            <th scope="col" className="w-[124px] text-start!">
              역량
            </th>
            <th scope="col" className="pe-9">
              <span className="visually-hidden">점수의 위치</span>
              <Scale ticks={ticks} getPosition={getPosition} />
            </th>
            {outdated && (
              <th scope="col" className="w-[92px]">
                {outdated.date}
                <br />
                이전 기준
              </th>
            )}
            {previous && (
              <th scope="col" className="w-[84px]">
                {previous.date}
              </th>
            )}
            <th scope="col" className="w-[84px]">
              {latest.date}
            </th>
            {previous && (
              <th scope="col" className="w-[84px]">
                변화
              </th>
            )}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {SKILLS.map((skill) => (
            <tr
              key={skill}
              className="border-t border-line-row *:text-end *:tabular-nums max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto_auto] max-md:items-baseline max-md:gap-x-3 max-md:pt-3.5 max-md:pb-2"
            >
              <th scope="row" className="title-sub text-start! text-ink">
                {skill}
              </th>
              <td className="pe-9 max-md:order-1 max-md:col-span-full max-md:px-2.5">
                <Lane
                  ticks={ticks}
                  getPosition={getPosition}
                  latest={latest.scores[skill]}
                  previous={previous?.scores[skill] ?? null}
                  outdated={outdated?.scores[skill] ?? null}
                />
              </td>
              {outdated && (
                <td className="text-cell text-muted max-md:order-2 max-md:text-start!">
                  <MobileLabel>이전 기준</MobileLabel>
                  {outdated.scores[skill]}
                </td>
              )}
              {previous && (
                <td className="max-md:text-cell max-md:order-3 max-md:col-span-2 max-md:col-end-[-1]">
                  <MobileLabel>{previous.date}</MobileLabel>
                  {previous.scores[skill]}
                </td>
              )}
              <td className="number-stat text-ink">{latest.scores[skill]}</td>
              {previous && (
                <td className="font-bold">
                  <Change
                    value={latest.scores[skill] - previous.scores[skill]}
                  />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-caption mt-4 flex items-start gap-2">
        <Icon icon={IconInfoCircle} size={16} className="mt-0.5" />
        <span>
          {outdated &&
            `${outdated.date} 응시는 채점 기준 버전 ${outdated.rubricVersion}로 채점해 변화에 넣지 않았습니다. `}
          응시마다 문제가 달라서 점수 차이에는 문제의 차이도 들어 있습니다.
        </span>
      </p>
    </section>
  );
}

function describeGrowth(
  latest: SkillScores,
  previous: SkillScores | null,
): string {
  if (!previous) {
    return '다음 응시부터 변화를 볼 수 있습니다';
  }
  const risenCount = SKILLS.filter(
    (skill) => latest[skill] > previous[skill],
  ).length;
  if (risenCount === SKILLS.length) {
    return '여섯 역량이 모두 지난 응시보다 올랐습니다';
  }
  return risenCount === 0
    ? '지난 응시보다 오른 역량이 없습니다'
    : `역량 ${risenCount}개가 지난 응시보다 올랐습니다`;
}

/** 값이 가장 큰 역량을 찾는다. 같으면 차트 순서에서 앞에 있는 것을 고른다. */
function findTopSkill(getValue: (skill: Skill) => number): Skill {
  return SKILLS.reduce((top, skill) =>
    getValue(skill) > getValue(top) ? skill : top,
  );
}

function summarizeSkills(
  latest: SkillScores,
  previous: SkillScores | null,
): string {
  const lowest = findTopSkill((skill) => -latest[skill]);
  const lowestText = `${withTopicParticle(lowest)} ${latest[lowest]}점으로 가장 낮습니다.`;
  if (!previous) {
    return lowestText;
  }
  const mostImproved = findTopSkill((skill) => latest[skill] - previous[skill]);
  const gain = latest[mostImproved] - previous[mostImproved];
  return gain > 0
    ? `${withSubjectParticle(mostImproved)} ${gain}점으로 가장 많이 올랐습니다. ${lowestText}`
    : lowestText;
}

interface MobileLabelProps {
  readonly children: string;
}

/** 좁은 화면에서는 열 제목이 없어 점수 앞에 뜻을 적는다. */
function MobileLabel({ children }: MobileLabelProps) {
  return (
    <span className="text-caption hidden pe-1 max-md:inline">{children}</span>
  );
}

interface ScaleProps {
  readonly ticks: readonly number[];
  readonly getPosition: (score: number) => string;
}

function Scale({ ticks, getPosition }: ScaleProps) {
  return (
    <span aria-hidden="true" className="relative block h-5">
      {ticks.map((tick) => (
        <span
          key={tick}
          className="label-head absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-(--head-ink) tabular-nums"
          style={{ left: getPosition(tick) }}
        >
          {tick}
        </span>
      ))}
    </span>
  );
}

interface ChangeProps {
  readonly value: number;
}

function Change({ value }: ChangeProps) {
  if (value === 0) {
    return '0점';
  }
  return value > 0 ? (
    <span className="text-blue-hover">+{value}점</span>
  ) : (
    <span className="text-improve">−{Math.abs(value)}점</span>
  );
}

interface LaneProps {
  readonly ticks: readonly number[];
  readonly getPosition: (score: number) => string;
  readonly latest: number;
  readonly previous: number | null;
  readonly outdated: number | null;
}

function Lane({ ticks, getPosition, latest, previous, outdated }: LaneProps) {
  return (
    <svg
      aria-hidden="true"
      width="100%"
      height="64"
      className="block overflow-visible"
    >
      {ticks.map((tick) => (
        <line
          key={tick}
          x1={getPosition(tick)}
          x2={getPosition(tick)}
          y1="0"
          y2="64"
          className="stroke-line"
        />
      ))}
      {outdated !== null && (
        <rect
          x={getPosition(outdated)}
          y="27"
          width="10"
          height="10"
          transform="translate(-5 0)"
          strokeWidth="2"
          className="fill-surface stroke-dim"
        />
      )}
      {previous !== null && (
        <>
          <line
            x1={getPosition(previous)}
            x2={getPosition(latest)}
            y1="32"
            y2="32"
            strokeWidth="6"
            className="stroke-blue"
          />
          <circle
            cx={getPosition(previous)}
            cy="32"
            r="6.5"
            strokeWidth="2.5"
            className="fill-surface stroke-blue"
          />
        </>
      )}
      <circle
        cx={getPosition(latest)}
        cy="32"
        r="9"
        strokeWidth="2"
        className="fill-blue stroke-surface"
      />
    </svg>
  );
}

interface LegendProps {
  readonly kind: MarkKind;
  readonly attempt: PastAttempt;
  readonly note?: string;
}

function Legend({ kind, attempt, note }: LegendProps) {
  return (
    <li className="flex items-center gap-2">
      <Mark kind={kind} />
      <span>
        {attempt.date}{' '}
        <strong className="font-medium text-ink">{attempt.title}</strong>
        {note && `, ${note}`}
      </span>
    </li>
  );
}

interface MarkProps {
  readonly kind: MarkKind;
}

function Mark({ kind }: MarkProps) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
      {kind === 'latest' && (
        <circle cx="9" cy="9" r="8" className="fill-blue" />
      )}
      {kind === 'previous' && (
        <circle
          cx="9"
          cy="9"
          r="6"
          strokeWidth="2.5"
          className="fill-surface stroke-blue"
        />
      )}
      {kind === 'outdated' && (
        <rect
          x="4"
          y="4"
          width="10"
          height="10"
          strokeWidth="2"
          className="fill-surface stroke-dim"
        />
      )}
    </svg>
  );
}
