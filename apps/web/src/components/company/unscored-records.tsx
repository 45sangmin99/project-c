'use client';

// 클라이언트 모듈의 createRecordHref를 부르므로 서버 컴포넌트로 둘 수 없다.
import { IconInfoCircle } from '@tabler/icons-react';
import { createRecordHref } from '../report/evidence-timeline';
import { Icon } from '../ui/icon';
import type { ApplicantResult } from './applicant-result';

export function MismatchNote() {
  return (
    <p className="text-cell mt-3.5 flex items-start gap-2 leading-[1.65]">
      <Icon icon={IconInfoCircle} size={17} className="mt-[3px] text-muted" />
      기록 불일치는 감점하지 않고 표시만 합니다. 응시자가 다른 기기에서 AI를
      썼는지는 확인할 수 없습니다.
    </p>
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
