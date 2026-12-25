'use client';

// 클라이언트 모듈의 createRecordHref를 부르므로 서버 컴포넌트로 둘 수 없다.
import { IconChevronDown } from '@tabler/icons-react';
import { createRecordHref } from '../report/evidence-timeline';
import type { Skill } from '../report/skills';
import { Icon } from '../ui/icon';
import { ApplicantMark, type ApplicantSide } from './applicant-mark';
import {
  createApplicantHref,
  type ApplicantPair,
  type ApplicantResult,
} from './applicant-result';
import { CriterionCard } from './criterion-card';
import { rankDifferences, type SkillDifference } from './skill-difference';

const MAX_SCORE = 100;
const MAX_SCALE_START = 50;
const SCALE_STEP = 10;
/** 표시와 점수가 칸을 벗어나지 않도록 눈금 양쪽에 두는 여백 */
const INSET = 40;
/** 점수가 비슷해도 두 표시가 겹치지 않도록 가운데에서 떼어 놓는 거리 */
const HALF_MARK_GAP = 14;
const NUMBER_OFFSET = 17;
const INITIALLY_OPEN_COUNT = 2;

const ROW_CLASS_NAME =
  'grid grid-cols-[128px_minmax(0,1fr)_92px_20px] gap-x-[18px] px-4 max-md:grid-cols-[minmax(0,1fr)_auto_20px] max-md:px-2.5';

interface SkillDifferencesProps {
  readonly examId: string;
  readonly pair: ApplicantPair;
}

/** 역량마다 두 점수의 거리를 그리고, 펼치면 세부 항목의 근거를 나란히 놓는다. */
export function SkillDifferences({ examId, pair }: SkillDifferencesProps) {
  const lowest = Math.min(
    ...pair.flatMap(({ scores }) => Object.values(scores)),
  );
  const scaleStart = Math.min(
    MAX_SCALE_START,
    Math.floor(lowest / SCALE_STEP) * SCALE_STEP,
  );
  return (
    <section aria-labelledby="differences-title" className="mt-11">
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
        <h2 id="differences-title" className="title-studio">
          역량별 차이와 근거
        </h2>
        <p className="text-cell text-muted">
          차이가 큰 역량부터 놓았습니다. 역량을 누르면 근거 기록이 열립니다.
        </p>
      </div>
      <div
        aria-hidden="true"
        className={`text-micro mt-4 border-b border-ink text-muted ${ROW_CLASS_NAME}`}
      >
        <span className="self-center max-md:col-span-full">
          {scaleStart}점부터 표시
        </span>
        <span className="relative block h-[30px] leading-[30px] tabular-nums max-md:col-span-full">
          {createTicks(scaleStart).map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2"
              style={{ left: getPosition(tick, scaleStart) }}
            >
              {tick}
            </span>
          ))}
        </span>
      </div>
      {rankDifferences(pair).map((difference, index) => (
        <SkillRow
          key={difference.skill}
          examId={examId}
          pair={pair}
          difference={difference}
          scaleStart={scaleStart}
          isInitiallyOpen={index < INITIALLY_OPEN_COUNT}
        />
      ))}
    </section>
  );
}

function createTicks(scaleStart: number): readonly number[] {
  // 낮은 점수가 있어 범위가 넓으면 좁은 화면에서 숫자가 붙지 않게 두 배로 띄운다.
  const step = MAX_SCORE - scaleStart > 60 ? SCALE_STEP * 2 : SCALE_STEP;
  const ticks: number[] = [];
  for (let tick = MAX_SCORE; tick >= scaleStart; tick -= step) {
    ticks.unshift(tick);
  }
  return ticks;
}

function getPosition(score: number, scaleStart: number): string {
  const ratio = (score - scaleStart) / (MAX_SCORE - scaleStart);
  return `calc(${INSET}px + (100% - ${INSET * 2}px) * ${ratio.toFixed(3)})`;
}

interface SkillRowProps extends SkillDifferencesProps {
  readonly difference: SkillDifference;
  readonly scaleStart: number;
  readonly isInitiallyOpen: boolean;
}

function SkillRow({
  examId,
  pair,
  difference,
  scaleStart,
  isInitiallyOpen,
}: SkillRowProps) {
  const { skill, points } = difference;
  const [first, second] = pair;
  return (
    <details open={isInitiallyOpen} className="group border-b border-line">
      <summary
        className={`cursor-pointer list-none items-center group-open:bg-blue-selected hover:bg-row-hover max-md:pt-3 [&::-webkit-details-marker]:hidden ${ROW_CLASS_NAME}`}
      >
        <span className="title-sub text-ink">{skill}</span>
        <ScoreLane pair={pair} skill={skill} scaleStart={scaleStart} />
        <span className="text-cell text-end whitespace-nowrap">
          <strong className="number-score text-ink tabular-nums">
            {points}
          </strong>
          점 차이
        </span>
        <Icon
          icon={IconChevronDown}
          className="text-muted group-open:rotate-180"
        />
      </summary>
      <div className="divide-y divide-divider border-t border-line bg-soft px-4 pb-2 max-md:px-3.5">
        {first.criteria[skill].map((evidence) => {
          const counterpart = second.criteria[skill].find(
            ({ name }) => name === evidence.name,
          );
          return (
            <div
              key={evidence.name}
              className="grid grid-cols-[128px_minmax(0,1fr)_minmax(0,1fr)] gap-x-7 gap-y-3.5 py-5 max-lg:grid-cols-1 max-md:gap-y-6"
            >
              <h3 className="label-field">{evidence.name}</h3>
              <CriterionCard
                evidence={evidence}
                recordHref={createHref(examId, first, evidence.recordId)}
                mark={<NamedMark side="first" name={first.name} />}
              />
              {counterpart && (
                <CriterionCard
                  evidence={counterpart}
                  recordHref={createHref(examId, second, counterpart.recordId)}
                  mark={<NamedMark side="second" name={second.name} />}
                />
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function createHref(
  examId: string,
  applicant: ApplicantResult,
  recordId: string,
): string {
  return `${createApplicantHref(examId, applicant.id)}${createRecordHref(recordId)}`;
}

interface NamedMarkProps {
  readonly side: ApplicantSide;
  readonly name: string;
}

function NamedMark({ side, name }: NamedMarkProps) {
  return (
    <>
      <ApplicantMark side={side} name={name} />
      <span className="visually-hidden">{name}</span>
    </>
  );
}

interface ScoreLaneProps {
  readonly pair: ApplicantPair;
  readonly skill: Skill;
  readonly scaleStart: number;
}

function ScoreLane({ pair, skill, scaleStart }: ScoreLaneProps) {
  const [first, second] = pair;
  const marks = [
    { side: 'first', name: first.name, score: first.scores[skill] },
    { side: 'second', name: second.name, score: second.scores[skill] },
  ] as const;
  const [left, right] =
    marks[0].score <= marks[1].score ? marks : [marks[1], marks[0]];
  const leftPosition = getPosition(left.score, scaleStart);
  const rightPosition = getPosition(right.score, scaleStart);
  const middle = getPosition((left.score + right.score) / 2, scaleStart);
  const leftMark = `min(${leftPosition}, ${middle} - ${HALF_MARK_GAP}px)`;
  const rightMark = `max(${rightPosition}, ${middle} + ${HALF_MARK_GAP}px)`;
  return (
    <span
      role="img"
      aria-label={marks
        .map(({ name, score }) => `${name} ${score}점`)
        .join(', ')}
      className="number-score relative block h-[58px] whitespace-nowrap text-ink tabular-nums max-md:order-1 max-md:col-span-full"
    >
      {createTicks(scaleStart).map((tick) => (
        <span
          key={tick}
          className="absolute inset-y-0 w-px bg-line"
          style={{ left: getPosition(tick, scaleStart) }}
        />
      ))}
      <span
        className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-ink opacity-22"
        style={{ left: leftMark, right: `calc(100% - ${rightMark})` }}
      />
      <span
        className="absolute top-1/2 -translate-1/2"
        style={{ left: leftMark }}
      >
        <ApplicantMark side={left.side} name={left.name} size={26} />
      </span>
      <span
        className="absolute top-1/2 -translate-1/2"
        style={{ left: rightMark }}
      >
        <ApplicantMark side={right.side} name={right.name} size={26} />
      </span>
      <span
        className="absolute top-1/2 -translate-y-1/2"
        style={{ right: `calc(100% - ${leftMark} + ${NUMBER_OFFSET}px)` }}
      >
        {left.score}
      </span>
      <span
        className="absolute top-1/2 -translate-y-1/2"
        style={{ left: `calc(${rightMark} + ${NUMBER_OFFSET}px)` }}
      >
        {right.score}
      </span>
    </span>
  );
}
