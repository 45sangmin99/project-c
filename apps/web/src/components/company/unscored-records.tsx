'use client';

// 클라이언트 모듈의 createRecordHref를 부르므로 서버 컴포넌트로 둘 수 없다.
import { IconInfoCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { createRecordHref } from '../report/evidence-timeline';
import { Icon } from '../ui/icon';
import { ApplicantMark } from './applicant-mark';
import {
  createApplicantHref,
  type ApplicantPair,
  type ApplicantResult,
} from './applicant-result';
import { formatMonthDay } from './exam-dates';

interface UnscoredRecordsProps {
  readonly examId: string;
  readonly timeLimitMinutes: number | null;
  readonly pair: ApplicantPair;
}

export function UnscoredRecords({
  examId,
  timeLimitMinutes,
  pair,
}: UnscoredRecordsProps) {
  return (
    <section aria-labelledby="unscored-title" className="mt-13">
      <h2 id="unscored-title" className="title-studio">
        점수에 넣지 않은 기록
      </h2>
      <div className="mt-3.5 divide-y divide-line-row border-t border-b border-t-ink border-b-line">
        <FactRow
          name="도구와 모델"
          pair={pair}
          render={(applicant) => applicant.tool}
        />
        <FactRow
          name="응시"
          pair={pair}
          render={({ finishedOn, usedMinutes }) =>
            `${formatMonthDay(finishedOn)}, ${timeLimitMinutes === null ? '' : timeLimitMinutes + '분 중 '}${usedMinutes}분 사용`
          }
        />
        <FactRow
          name="기록 불일치"
          pair={pair}
          render={(applicant) => (
            <Mismatches
              applicant={applicant}
              baseHref={createApplicantHref(examId, applicant.id)}
            />
          )}
        />
      </div>
      <MismatchNote />
    </section>
  );
}

export function MismatchNote() {
  return (
    <p className="text-cell mt-3.5 flex items-start gap-2 leading-[1.65]">
      <Icon icon={IconInfoCircle} size={17} className="mt-[3px] text-muted" />
      기록 불일치는 감점하지 않고 표시만 합니다. 응시자가 다른 기기에서 AI를
      썼는지는 확인할 수 없습니다.
    </p>
  );
}

interface FactRowProps {
  readonly name: string;
  readonly pair: ApplicantPair;
  readonly render: (applicant: ApplicantResult) => ReactNode;
}

function FactRow({ name, pair, render }: FactRowProps) {
  return (
    <div className="grid grid-cols-[128px_minmax(0,1fr)_minmax(0,1fr)] gap-x-7 gap-y-2.5 p-4 max-lg:grid-cols-1">
      <h3 className="label-field">{name}</h3>
      {pair.map((applicant, index) => (
        <div key={applicant.id} className="flex min-w-0 items-start gap-2.5">
          <ApplicantMark
            side={index === 0 ? 'first' : 'second'}
            name={applicant.name}
          />
          <div className="min-w-0 leading-[1.6]">
            <span className="visually-hidden">{applicant.name}: </span>
            {render(applicant)}
          </div>
        </div>
      ))}
    </div>
  );
}

interface MismatchesProps {
  readonly applicant: ApplicantResult;
  /** 행동 기록이 있는 화면. 같은 화면이면 빈 문자열이다. */
  readonly baseHref: string;
}

/** AI 기록 없이 바뀐 파일 */
export function Mismatches({ applicant, baseHref }: MismatchesProps) {
  const mismatches = applicant.records.filter(
    ({ kind }) => kind === 'unrecorded',
  );
  if (mismatches.length === 0) {
    return <strong className="font-semibold text-ink">없음</strong>;
  }
  return (
    <>
      <strong className="font-semibold text-ink">{mismatches.length}곳</strong>
      {mismatches.map(({ id, time, text }) => (
        <span key={id}>
          , 시작 후 {time}
          <a
            href={`${baseHref}${createRecordHref(id)}`}
            className="block w-fit font-mono text-[0.875rem] tracking-normal text-blue-hover underline hover:text-ink"
          >
            {text}
          </a>
        </span>
      ))}
      AI 기록 없이 파일이 바뀌었습니다. 직접 고친 코드일 수 있습니다.
    </>
  );
}
