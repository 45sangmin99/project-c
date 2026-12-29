import Link from 'next/link';
import { joinClassNames } from '@/lib/class-names';
import { withTopicParticle } from '@/lib/particle';
import { ButtonLink } from '../ui/button';
import type { CompanyExam, ExamApplicant } from './exam';
import {
  addDays,
  countDaysBetween,
  formatMonth,
  formatMonthDay,
  getMonthStart,
} from './exam-dates';

/** 응시 기간이 끝난 뒤 기록을 남겨 두는 날. 기업이 정한 값을 API가 줄 때까지 쓴다. */
const KEEP_DAYS = 90;
/** 지원자가 이보다 많으면 이름 대신 수를 적는다. */
const MAX_LISTED_NAMES = 3;

const ROW_GRID =
  'grid grid-cols-[330px_minmax(0,1fr)_138px] gap-x-6 max-lg:grid-cols-[250px_minmax(0,1fr)_100px] max-[860px]:grid-cols-[minmax(0,1fr)_auto]';
const CHART_PLACE = 'max-[860px]:col-span-full max-[860px]:row-start-2';

interface ExamLife {
  readonly exam: CompanyExam;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly deletedOn: string;
}

interface Axis {
  /** 달마다 1일 */
  readonly months: readonly string[];
  readonly getPosition: (date: string) => number;
  readonly today: string;
}

function toExamLife(exam: CompanyExam): ExamLife {
  const { startsOn, endsOn } = exam;
  if (!startsOn || !endsOn) {
    throw new Error(`응시 기간이 없는 끝난 시험: ${exam.id}`);
  }
  return { exam, startsOn, endsOn, deletedOn: addDays(endsOn, KEEP_DAYS) };
}

/** 가장 이른 응시 기간의 달부터 마지막 기록을 지우는 달까지 그린다. */
function createAxis(lives: readonly ExamLife[], today: string): Axis {
  const starts = lives.map(({ startsOn }) => startsOn).sort();
  const deletions = lives.map(({ deletedOn }) => deletedOn).sort();
  const axisStart = getMonthStart(starts[0]);
  const axisEnd = getMonthStart(deletions[deletions.length - 1], 1);
  const dayCount = countDaysBetween(axisStart, axisEnd);
  const months: string[] = [];
  for (
    let month = axisStart;
    month < axisEnd;
    month = getMonthStart(month, 1)
  ) {
    months.push(month);
  }
  return {
    months,
    getPosition: (date) => (countDaysBetween(axisStart, date) / dayCount) * 100,
    today,
  };
}

interface ClosedExamsProps {
  readonly exams: readonly CompanyExam[];
  /** YYYY-MM-DD */
  readonly today: string;
}

/** 응시 기간과 기록이 남아 있는 기간을 같은 달력 위에 놓는다. */
export function ClosedExams({ exams, today }: ClosedExamsProps) {
  const lives = exams
    .map(toExamLife)
    .filter(({ deletedOn }) => deletedOn > today);
  if (lives.length === 0) {
    return null;
  }
  const axis = createAxis(lives, today);
  const todayPosition = `${axis.getPosition(today)}%`;
  return (
    <section aria-labelledby="closed-exams" className="mt-16">
      <h2 id="closed-exams" className="title-studio">
        끝난 시험
      </h2>
      <p className="mt-1 leading-[1.65]">
        응시 기간이 끝나고 기업이 정한 {KEEP_DAYS}일이 지나면 시험 기록을
        지웁니다. 지운 기록은 되돌릴 수 없습니다.
      </p>
      <div
        aria-hidden="true"
        className={joinClassNames(ROW_GRID, 'mt-2.5 border-b border-ink')}
      >
        <div className="text-caption flex flex-wrap items-end gap-x-4 pb-2">
          <span className="flex items-center gap-[7px]">
            <span className="h-2.5 w-[18px] bg-(--cell-ink)" />
            응시 기간
          </span>
          <span className="flex items-center gap-[7px]">
            <span className="h-2.5 w-[18px] border border-(--filter-on-border) bg-(--type-on-bg)" />
            기록이 남아 있는 기간
          </span>
        </div>
        <div className={joinClassNames('relative h-[62px]', CHART_PLACE)}>
          {axis.months.map((month) => (
            <span
              key={month}
              className="text-caption absolute bottom-2 ps-[7px] whitespace-nowrap text-muted"
              style={{ left: `${axis.getPosition(month)}%` }}
            >
              {formatMonth(month)}
            </span>
          ))}
          <span
            className="absolute top-1.5 -translate-x-1/2 bg-ink px-2 py-0.5 text-[0.75rem] font-semibold whitespace-nowrap text-on-fill"
            style={{ left: todayPosition }}
          >
            오늘
          </span>
          <span
            className="absolute top-[26px] bottom-0 w-0.5 bg-ink"
            style={{ left: todayPosition }}
          />
        </div>
      </div>
      <ul>
        {lives.map((life) => (
          <ClosedExamRow key={life.exam.id} life={life} axis={axis} />
        ))}
      </ul>
    </section>
  );
}

interface ClosedExamRowProps {
  readonly life: ExamLife;
  readonly axis: Axis;
}

function ClosedExamRow({ life, axis }: ClosedExamRowProps) {
  const { exam } = life;
  const compareHref = `/company/exams/${exam.id}/compare`;
  const completed = exam.applicants.filter(
    ({ state }) => state === 'completed',
  );
  return (
    <li className={joinClassNames(ROW_GRID, 'border-b border-line')}>
      <div className="py-5 max-[860px]:pb-3">
        <h3 className="title-sub">
          {completed.length > 0 ? (
            <Link href={compareHref} className="hover:text-blue-hover">
              {exam.name}
            </Link>
          ) : (
            exam.name
          )}
        </h3>
        <p className="text-cell mt-[3px]">{exam.problemTitle}</p>
        <p className="text-cell mt-[3px]">
          {describeApplicants(exam.applicants)}
        </p>
      </div>
      <LifeChart life={life} axis={axis} />
      <div className="flex items-center justify-end">
        {completed.length === 1 && (
          <ButtonLink
            href={`/company/exams/${exam.id}/applicants/${completed[0].id}`}
            aria-label={`${exam.name} ${completed[0].name} 결과 보기`}
          >
            결과 보기
          </ButtonLink>
        )}
        {completed.length > 1 && (
          <ButtonLink
            href={compareHref}
            aria-label={`${exam.name} 지원자 비교하기`}
          >
            비교하기
          </ButtonLink>
        )}
      </div>
    </li>
  );
}

function describeApplicants(applicants: readonly ExamApplicant[]): string {
  const isCompleted = ({ state, hasWithdrawn }: ExamApplicant) =>
    state === 'completed' && !hasWithdrawn;
  const completed = applicants.filter(isCompleted);
  const others = applicants.filter((applicant) => !isCompleted(applicant));
  if (applicants.length > MAX_LISTED_NAMES) {
    return `지원자 ${applicants.length}명 중 ${completed.length}명 완료`;
  }
  const completedNames = completed.map(({ name }) => name).join(', ');
  const otherNames = others.map(({ name }) => name).join(', ');
  if (others.length === 0) {
    return `${completedNames} 모두 완료`;
  }
  return completed.length === 0
    ? `${withTopicParticle(otherNames)} 마치지 않음`
    : `${completedNames} 완료, ${withTopicParticle(otherNames)} 마치지 않음`;
}

interface LifeChartProps {
  readonly life: ExamLife;
  readonly axis: Axis;
}

function LifeChart({ life, axis }: LifeChartProps) {
  const { startsOn, endsOn, deletedOn } = life;
  const { getPosition, today } = axis;
  const start = getPosition(startsOn);
  const closed = getPosition(addDays(endsOn, 1));
  const deleted = getPosition(deletedOn);
  const todayPosition = getPosition(today);
  // 글은 오늘을 가리키는 선의 넓은 쪽에 둔다.
  const textPlace =
    todayPosition >= 50
      ? { right: `calc(${100 - todayPosition}% + 6px)` }
      : { left: `calc(${todayPosition}% + 8px)` };
  return (
    <div
      className={joinClassNames(
        'relative min-h-[118px] max-[860px]:min-h-[100px]',
        CHART_PLACE,
      )}
    >
      <span aria-hidden="true">
        {axis.months.map((month) => (
          <span
            key={month}
            className="absolute inset-y-0 w-px bg-line-row"
            style={{ left: `${getPosition(month)}%` }}
          />
        ))}
        <span
          className="absolute top-[34px] h-[22px] bg-(--cell-ink)"
          style={{ left: `${start}%`, width: `${closed - start}%` }}
        />
        <span
          className="absolute top-[34px] h-[22px] border border-s-0 border-(--filter-on-border) bg-(--type-on-bg)"
          style={{ left: `${closed}%`, width: `${deleted - closed}%` }}
        />
        <span
          className="absolute top-0 -bottom-px w-0.5 bg-ink"
          style={{ left: `${todayPosition}%` }}
        />
      </span>
      <p
        className="text-cell absolute top-16 bg-surface px-1.5 leading-[1.4]! whitespace-nowrap"
        style={textPlace}
      >
        <strong className="font-[690] text-ink">
          {formatMonthDay(deletedOn)}에 기록 삭제
        </strong>
        , {countDaysBetween(today, deletedOn)}일 남음
      </p>
    </div>
  );
}
