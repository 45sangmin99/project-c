import { TextLink } from '../ui/button';
import { ApplicantMark, type ApplicantSide } from './applicant-mark';
import {
  createApplicantHref,
  type ApplicantPair,
  type ApplicantResult,
} from './applicant-result';
import { CompareRadar } from './compare-radar';
import { rankDifferences } from './skill-difference';

interface ComparisonSummaryProps {
  readonly examId: string;
  readonly pair: ApplicantPair;
  /** 차이가 큰 두 역량에서 두 사람이 다르게 한 일. 아직 없으면 null이다. */
  readonly summary: string | null;
}

/** 점수가 높은 사람을 가리지 않고, 어느 역량이 얼마나 다른지만 적는다. */
export function ComparisonSummary({
  examId,
  pair,
  summary,
}: ComparisonSummaryProps) {
  const [largest, next, third] = rankDifferences(pair);
  return (
    <section
      aria-labelledby="summary-title"
      className="mt-[26px] grid grid-cols-[minmax(0,1fr)_460px] items-center gap-x-14 gap-y-5 max-lg:grid-cols-1"
    >
      <div>
        <h2
          id="summary-title"
          className="text-[1.75rem] leading-[1.35] font-[750] tracking-[-0.04em]"
        >
          {largest.points === 0 ? (
            '여섯 역량의 점수가 모두 같습니다'
          ) : next.points === 0 ? (
            `${largest.skill}에서만 ${largest.points}점 차이가 납니다`
          ) : (
            <>
              {largest.skill}에서 {largest.points}점,
              <br />
              {next.skill}에서 {next.points}점 차이가 납니다
            </>
          )}
        </h2>
        <p className="text-post mt-3.5 mb-[26px] max-w-[560px]">
          {summary}{' '}
          {next.points > 0 &&
            (third.points > 0
              ? `나머지 네 역량의 차이는 ${third.points}점 이하입니다.`
              : '나머지 네 역량의 점수는 같습니다.')}
        </p>
        <ul>
          <Applicant examId={examId} side="first" result={pair[0]} />
          <Applicant examId={examId} side="second" result={pair[1]} />
        </ul>
      </div>
      <CompareRadar pair={pair} />
    </section>
  );
}

interface ApplicantProps {
  readonly examId: string;
  readonly side: ApplicantSide;
  readonly result: ApplicantResult;
}

function Applicant({ examId, side, result }: ApplicantProps) {
  const { id, name, tool } = result;
  return (
    <li className="flex items-center gap-3 border-t border-line py-[13px]">
      <ApplicantMark side={side} name={name} size={30} />
      <div className="me-auto min-w-0">
        <strong className="title-sub block text-ink">{name}</strong>
        <span className="text-cell">{tool}</span>
      </div>
      <TextLink
        href={createApplicantHref(examId, id)}
        aria-label={`${name}의 결과 보기`}
        className="shrink-0"
      >
        결과 보기
      </TextLink>
      <svg
        aria-hidden="true"
        width="56"
        height="12"
        className="ms-3 block max-md:ms-1"
      >
        {side === 'first' ? (
          <>
            <path d="M0 6H56" strokeWidth="2.5" className="stroke-blue" />
            <circle cx="28" cy="6" r="4.5" className="fill-blue" />
          </>
        ) : (
          <>
            <path
              d="M0 6H56"
              strokeWidth="2"
              strokeDasharray="6 4"
              className="stroke-ink"
            />
            <rect
              x="24"
              y="2"
              width="8"
              height="8"
              strokeWidth="2"
              className="fill-surface stroke-ink"
            />
          </>
        )}
      </svg>
    </li>
  );
}
