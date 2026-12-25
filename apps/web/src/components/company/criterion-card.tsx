import type { ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { CriterionEvidence, EvidenceKind } from './applicant-result';

/** 명령과 파일 이름은 고정폭 글꼴로 적는다. */
const CODE_KINDS: readonly EvidenceKind[] = ['실행한 명령', '자료를 연 기록'];

interface CriterionCardProps {
  readonly evidence: CriterionEvidence;
  /** 원래 기록이 있는 자리. 같은 화면이면 #으로 시작한다. */
  readonly recordHref: string;
  /** 누구의 근거인지 나타내는 표시. 한 사람의 화면에는 넣지 않는다. */
  readonly mark?: ReactNode;
}

/** 세부 항목 하나의 근거 기록과 점수, 그 점수를 준 이유 */
export function CriterionCard({
  evidence,
  recordHref,
  mark,
}: CriterionCardProps) {
  const { kind, minutes, points, maxPoints, text, explanation } = evidence;
  return (
    <div className="min-w-0">
      <div className="text-caption flex items-center gap-[9px]">
        {mark}
        <strong className="font-semibold text-ink">{kind}</strong>
        {minutes !== null && <span>시작 후 {minutes}분</span>}
        <span className="ms-auto whitespace-nowrap tabular-nums">
          <strong className="text-[0.9375rem] font-[720] text-ink">
            {points}
          </strong>{' '}
          / {maxPoints}
        </span>
      </div>
      {/* 옮겨 간 기록을 :target으로 강조하려면 주소를 새로 열어야 해서 Link를 쓰지 않는다. */}
      <a
        href={recordHref}
        className={joinClassNames(
          'mt-[9px] mb-2.5 block rounded-control border border-control-border bg-surface px-3.5 py-3 leading-[1.6] text-ink hover:border-control-border-hover hover:bg-row-hover',
          CODE_KINDS.includes(kind)
            ? 'font-mono text-[0.875rem] font-semibold tracking-normal'
            : 'font-[630]',
        )}
      >
        {text}
      </a>
      <p className="text-cell leading-[1.65]">{explanation}</p>
    </div>
  );
}
