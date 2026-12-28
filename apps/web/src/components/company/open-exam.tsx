import { IconCheck, IconCopy } from '@tabler/icons-react';
import Link from 'next/link';
import { joinClassNames } from '@/lib/class-names';
import { AttemptStatus } from '../attempt/attempt-status';
import { Button, ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import type { CompanyExam, ExamApplicant } from './exam';
import {
  addDays,
  countDaysBetween,
  formatMonth,
  formatMonthDay,
  formatPeriod,
  getDayOfMonth,
  getWeekday,
} from './exam-dates';

/** 날짜를 적는 칸이 이보다 많아지면 며칠씩 건너뛰며 적는다. */
const MAX_DAY_LABELS = 14;
/** 남은 기간이 이 비율보다 좁으면 띠 안에 글이 들어가지 않는다. */
const MIN_LABEL_RATIO = 0.4;

const LANE_GRID =
  'grid grid-cols-[190px_minmax(0,1fr)_138px] max-lg:grid-cols-[168px_minmax(0,1fr)_122px] max-[860px]:grid-cols-[minmax(0,1fr)_auto]';
const TRACK_PLACE = 'max-[860px]:col-span-full max-[860px]:row-start-2';

interface Period {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly today: string;
}

interface OpenExamProps {
  readonly exam: CompanyExam;
  /** YYYY-MM-DD */
  readonly today: string;
  /** 응시 현황을 볼 수 있는지 */
  readonly canMonitor: boolean;
  readonly onCopyLink: (applicant: ExamApplicant) => void;
}

/** 응시 기간을 하루 한 칸으로 놓고 지원자를 한 줄씩 얹는다. */
export function OpenExam({
  exam,
  today,
  canMonitor,
  onCopyLink,
}: OpenExamProps) {
  const { startsOn, endsOn, applicants } = exam;
  if (!startsOn || !endsOn) {
    throw new Error(`응시 기간이 없는 진행 중인 시험: ${exam.id}`);
  }
  const period = { startsOn, endsOn, today };
  const titleId = `exam-${exam.id}`;
  const compareHref = `/company/exams/${exam.id}/compare`;
  const completedCount = applicants.filter(
    ({ state }) => state === 'completed',
  ).length;

  return (
    <section
      aria-labelledby={titleId}
      className="mt-16 first-of-type:mt-[34px]"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-[22px]">
        <div className="min-w-0">
          <h2 id={titleId} className="title-part">
            {completedCount > 0 ? (
              <Link href={compareHref} className="hover:text-blue-hover">
                {exam.name}
              </Link>
            ) : (
              exam.name
            )}
          </h2>
          <div className="mt-[3px]">
            <MetaLine>
              <span>{exam.problemTitle}</span>
              {exam.timeLimitMinutes !== null && (
                <span>{exam.timeLimitMinutes}분</span>
              )}
              <span>{formatPeriod(startsOn, endsOn)}</span>
            </MetaLine>
          </div>
          <p className="mt-6 text-[2.375rem] leading-[1.32] font-[780] tracking-[-0.045em] text-ink max-md:text-[1.6875rem]">
            {describeProgress(applicants, period)},
            <br />
            {describeTimeLeft(period)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {canMonitor && (
            <ButtonLink href={`/company/exams/${exam.id}/monitor`} size="large">
              응시 현황 보기
            </ButtonLink>
          )}
          {completedCount > 1 && (
            <ButtonLink href={compareHref} size="large">
              완료한 {completedCount}명 비교하기
            </ButtonLink>
          )}
        </div>
      </div>
      <div
        className={joinClassNames(LANE_GRID, 'mt-[30px] border-b border-ink')}
      >
        <DayHeads period={period} />
      </div>
      <ul>
        {applicants.map((applicant) => (
          <Lane
            key={applicant.id}
            exam={exam}
            applicant={applicant}
            period={period}
            onCopyLink={() => onCopyLink(applicant)}
          />
        ))}
      </ul>
      <p className="text-chat mt-3.5">
        응시 링크는 한 번만 쓸 수 있습니다. Sphinx는 링크를 메일로 보내지 않으니
        복사해서 지원자에게 직접 전해 주세요. 지원자가 시작하면 ‘사용한 링크’로
        바뀌고 더는 복사할 수 없습니다.
      </p>
    </section>
  );
}

function describeProgress(
  applicants: readonly ExamApplicant[],
  { startsOn, today }: Period,
): string {
  if (today < startsOn) {
    return '아직 응시 기간이 아니고';
  }
  const waiting = applicants.filter(({ state }) => state === 'not-started');
  if (waiting.length === applicants.length) {
    return '아직 아무도 시작하지 않았고';
  }
  if (waiting.length > 0) {
    return waiting.length === 1
      ? `${waiting[0].name}만 아직 시작하지 않았고`
      : `지원자 ${waiting.length}명이 아직 시작하지 않았고`;
  }
  return applicants.every(({ state }) => state === 'completed')
    ? '지원자가 모두 마쳤고'
    : '지원자가 모두 시작했고';
}

function describeTimeLeft({ startsOn, endsOn, today }: Period): string {
  if (today < startsOn) {
    return `시작까지 ${countDaysBetween(today, startsOn)}일 남았습니다`;
  }
  const daysLeft = countDaysBetween(today, endsOn);
  return daysLeft === 0
    ? '오늘 마감합니다'
    : `마감까지 ${daysLeft}일 남았습니다`;
}

function countDays({ startsOn, endsOn }: Period): number {
  return countDaysBetween(startsOn, endsOn) + 1;
}

function getLabelStep(period: Period): number {
  return Math.ceil(countDays(period) / MAX_DAY_LABELS);
}

function toPercent(ratio: number): string {
  return `${ratio * 100}%`;
}

/** 시작한 날부터 몇 번째 칸인지로 자리를 정한다. */
function getDaySlot(
  period: Period,
  index: number,
): { readonly left: string; readonly width: string } {
  const dayCount = countDays(period);
  return { left: toPercent(index / dayCount), width: toPercent(1 / dayCount) };
}

/** 오늘과 마감일은 꼭 적고, 두 날짜와 겹치는 다른 날짜는 뺀다. */
function pickLabeledDays(period: Period): readonly number[] {
  const step = getLabelStep(period);
  const lastIndex = countDays(period) - 1;
  const todayIndex = countDaysBetween(period.startsOn, period.today);
  const required = [
    ...(todayIndex >= 0 ? [todayIndex] : []),
    ...(todayIndex === lastIndex || Math.abs(lastIndex - todayIndex) < step
      ? []
      : [lastIndex]),
  ];
  const regular: number[] = [];
  for (let index = 0; index <= lastIndex; index += step) {
    if (required.every((day) => Math.abs(day - index) >= step)) {
      regular.push(index);
    }
  }
  return [...regular, ...required];
}

/** 며칠씩 건너뛰며 적을 때는 요일 대신 달이 바뀌는 곳에만 달을 적는다. */
function getDayName(period: Period, index: number): string {
  const date = addDays(period.startsOn, index);
  const step = getLabelStep(period);
  if (step === 1) {
    return getWeekday(date);
  }
  const isNewMonth = index === 0 || getDayOfMonth(date) <= step;
  return isNewMonth ? formatMonth(date) : '\u00a0';
}

interface DayHeadsProps {
  readonly period: Period;
}

function DayHeads({ period }: DayHeadsProps) {
  const { startsOn, endsOn, today } = period;
  const description = `응시 기간 ${formatPeriod(startsOn, endsOn)} ${countDays(period)}일. 오늘은 ${formatMonthDay(today)}`;
  return (
    <div
      role="img"
      aria-label={description}
      className={joinClassNames(
        'relative col-start-2 h-[54px] max-[860px]:col-start-1',
        TRACK_PLACE,
      )}
    >
      {pickLabeledDays(period).map((index) => {
        const date = addDays(startsOn, index);
        const isToday = date === today;
        const isLast = date === endsOn;
        return (
          <span
            key={date}
            className="absolute inset-y-0 flex justify-center"
            style={getDaySlot(period, index)}
          >
            <span
              className={joinClassNames(
                'grid min-w-full shrink-0 content-center justify-items-center whitespace-nowrap',
                isToday && 'bg-ink text-on-fill',
                !isToday && isLast && 'text-ink',
                !isToday && !isLast && date < today && 'text-muted',
              )}
            >
              <span
                className={joinClassNames(
                  'text-[0.75rem] leading-[1.4] max-md:text-[0.6875rem]',
                  (isToday || isLast) && 'font-semibold',
                )}
              >
                {isToday ? '오늘' : isLast ? '마감' : getDayName(period, index)}
              </span>
              <span
                className={joinClassNames(
                  'text-[1.0625rem] leading-[1.3] tabular-nums max-md:text-[0.875rem]',
                  isToday || isLast ? 'font-[760]' : 'font-[620]',
                )}
              >
                {getDayOfMonth(date)}
              </span>
            </span>
          </span>
        );
      })}
    </div>
  );
}

interface LaneProps {
  readonly exam: CompanyExam;
  readonly applicant: ExamApplicant;
  readonly period: Period;
  readonly onCopyLink: () => void;
}

function Lane({ exam, applicant, period, onCopyLink }: LaneProps) {
  const { name, state, finishedOn } = applicant;
  return (
    <li className={joinClassNames(LANE_GRID, 'border-b border-line')}>
      <div className="flex min-w-0 items-center justify-between gap-2.5 pe-5 max-[860px]:justify-start max-[860px]:pt-3.5 max-[860px]:pb-2.5">
        <strong className="title-sub min-w-0 text-ink">{name}</strong>
        <AttemptStatus state={state} />
      </div>
      <div
        className={joinClassNames(
          'relative h-[76px] self-center max-md:h-14',
          TRACK_PLACE,
        )}
      >
        <TrackDays period={period} />
        {finishedOn && (
          <FinishedMark
            period={period}
            finishedOn={finishedOn}
            timeLimitMinutes={exam.timeLimitMinutes}
            usedMinutes={applicant.usedMinutes}
          />
        )}
        {state === 'not-started' && <StartableMark period={period} />}
        <span
          aria-hidden="true"
          className="absolute top-0 right-0 -bottom-px w-px bg-ink"
        />
      </div>
      <div className="flex items-center justify-end max-[860px]:pt-3.5 max-[860px]:pb-2.5">
        <LaneAction
          examId={exam.id}
          applicant={applicant}
          onCopyLink={onCopyLink}
        />
      </div>
    </li>
  );
}

interface LaneActionProps {
  readonly examId: string;
  readonly applicant: ExamApplicant;
  readonly onCopyLink: () => void;
}

function LaneAction({ examId, applicant, onCopyLink }: LaneActionProps) {
  const { id, name, state } = applicant;
  if (state === 'not-started') {
    return (
      <Button
        variant="subtle"
        aria-label={`${name} 응시 링크 복사`}
        onClick={onCopyLink}
      >
        <Icon icon={IconCopy} size={16} />
        링크 복사
      </Button>
    );
  }
  if (state === 'completed') {
    return (
      <ButtonLink
        href={`/company/exams/${examId}/applicants/${id}`}
        aria-label={`${name} 결과 보기`}
      >
        결과 보기
      </ButtonLink>
    );
  }
  return <span className="text-cell text-muted">사용한 링크</span>;
}

interface TrackDaysProps {
  readonly period: Period;
}

/** 지난 날, 오늘, 남은 날을 바탕색으로 나누고 날짜를 적은 간격마다 선을 긋는다. */
function TrackDays({ period }: TrackDaysProps) {
  const dayCount = countDays(period);
  const step = getLabelStep(period);
  const todayIndex = countDaysBetween(period.startsOn, period.today);
  const lines: number[] = [];
  for (let index = 0; index < dayCount; index += step) {
    lines.push(index);
  }
  return (
    <span aria-hidden="true">
      {todayIndex >= 0 && (
        <>
          <span
            className="absolute inset-y-0 left-0 bg-soft"
            style={{ width: toPercent(todayIndex / dayCount) }}
          />
          <span
            className="absolute inset-y-0 bg-(--type-on-bg)"
            style={getDaySlot(period, todayIndex)}
          />
        </>
      )}
      {lines.map((index) => (
        <span
          key={index}
          className="absolute inset-y-0 w-px bg-line-row"
          style={{ left: toPercent(index / dayCount) }}
        />
      ))}
    </span>
  );
}

interface FinishedMarkProps {
  readonly period: Period;
  readonly finishedOn: string;
  readonly timeLimitMinutes: number | null;
  readonly usedMinutes: number | null;
}

/** 글은 칸이 더 많이 남은 쪽에 둔다. */
function FinishedMark({
  period,
  finishedOn,
  timeLimitMinutes,
  usedMinutes,
}: FinishedMarkProps) {
  const dayCount = countDays(period);
  const index = countDaysBetween(period.startsOn, finishedOn);
  const isTextAfter = index + 1 <= dayCount / 2;
  return (
    <>
      <span
        aria-hidden="true"
        className="absolute inset-y-0 flex items-center justify-center"
        style={getDaySlot(period, index)}
      >
        <span className="grid h-10 w-full min-w-6 shrink-0 place-items-center border border-pass-border bg-(--done-bg) text-pass-ink">
          <Icon icon={IconCheck} size={20} />
        </span>
      </span>
      <span
        className="text-cell absolute inset-y-0 flex flex-col justify-center px-3 leading-[1.4]! whitespace-nowrap"
        style={
          isTextAfter
            ? { left: toPercent((index + 1) / dayCount) }
            : { right: toPercent(1 - index / dayCount) }
        }
      >
        <strong className="font-[680] text-ink">
          {formatMonthDay(finishedOn)} 완료
        </strong>
        {usedMinutes !== null && (
          <span className="max-md:hidden">
            {timeLimitMinutes !== null && `${timeLimitMinutes}분 중 `}
            {usedMinutes}분 사용
          </span>
        )}
      </span>
    </>
  );
}

interface StartableMarkProps {
  readonly period: Period;
}

function StartableMark({ period }: StartableMarkProps) {
  const { startsOn, endsOn, today } = period;
  const hasOpened = startsOn <= today;
  const startIndex = hasOpened ? countDaysBetween(startsOn, today) : 0;
  const startRatio = startIndex / countDays(period);
  const isTextInside = 1 - startRatio >= MIN_LABEL_RATIO;
  const text = hasOpened
    ? `${getDayOfMonth(endsOn)}일까지 시작 가능`
    : `${formatMonthDay(startsOn)}부터 시작 가능`;
  return (
    <span
      className="absolute inset-y-0 right-0 flex items-center"
      style={{ left: toPercent(startRatio) }}
    >
      <span className="label-button flex h-10 w-full items-center border border-blue bg-blue-bg px-3 font-semibold! whitespace-nowrap text-blue-hover">
        {isTextInside && text}
      </span>
      {!isTextInside && (
        <span className="label-button absolute right-full px-3 font-semibold! whitespace-nowrap text-blue-hover">
          {text}
        </span>
      )}
    </span>
  );
}
