import {
  IconCircleCheck,
  IconCircleDashed,
  IconCircleMinus,
  IconCircleX,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Note } from '../ui/layout';
import type { CheckGroup, CheckStatus, VerifyCheck } from './authored-problem';

interface CheckStatusView {
  readonly label: string;
  readonly icon: TablerIcon;
  readonly className: string;
}

const STATUS_VIEWS: Readonly<Record<CheckStatus, CheckStatusView>> = {
  passed: {
    label: '통과',
    icon: IconCircleCheck,
    className: 'mt-0.5 text-pass-ink',
  },
  failed: {
    label: '통과 못 함',
    icon: IconCircleX,
    className: 'mt-0.5 text-red',
  },
  unexecuted: {
    label: '실행 안 함',
    icon: IconCircleMinus,
    className: 'mt-0.5 text-muted',
  },
  stale: {
    label: '확인 전',
    icon: IconCircleDashed,
    className: 'mt-0.5 text-muted',
  },
};

const GROUPS: readonly { readonly group: CheckGroup; readonly name: string }[] =
  [
    { group: 'grader', name: '채점기' },
    { group: 'client', name: 'AI 고객의 답' },
  ];

interface VerifyChecksProps {
  readonly checks: readonly VerifyCheck[];
  /** 공개를 신청할 수 없는 이유. 신청할 수 있으면 null이다. */
  readonly blockedReason?: string | null;
  readonly onRun?: () => void;
  readonly onRequestPublish?: () => void;
  readonly isReadOnly?: boolean;
}

export function VerifyChecks({
  checks,
  blockedReason = null,
  onRun,
  onRequestPublish,
  isReadOnly = false,
}: VerifyChecksProps) {
  const isFirstRun = checks.every(({ status }) => status === 'stale');
  return (
    <section aria-labelledby="checks-title">
      <h2 id="checks-title" className="title-studio">
        공개 전 확인
      </h2>
      {checks.some(({ status }) => status === 'unexecuted') && (
        <div className="mt-3.5">
          <Note>
            채점기와 AI 고객은 아직 연결되지 않았습니다. ‘실행 안 함’으로 표시한
            항목은 적은 내용과 파일 목록만 봤습니다.
          </Note>
        </div>
      )}
      <div className="mt-[18px] grid grid-cols-2 items-start gap-x-14 gap-y-[30px] max-lg:grid-cols-1">
        {GROUPS.map(({ group, name }) => (
          <div key={group}>
            <h3 className="title-part border-b border-ink pb-2.5">{name}</h3>
            <ul>
              {checks
                .filter((check) => check.group === group)
                .map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
            </ul>
          </div>
        ))}
      </div>
      {!isReadOnly && (
        <div className="mt-[26px] flex flex-wrap items-center justify-end gap-x-[9px] gap-y-3">
          <p
            id="publish-blocked"
            className="text-cell me-auto leading-[1.65] max-md:w-full"
          >
            {blockedReason ??
              '신청하면 운영자가 살펴보고 승인합니다. 승인해도 문제 목록에는 아직 나오지 않습니다.'}
          </p>
          <Button size="large" onClick={onRun}>
            {isFirstRun ? '확인하기' : '모두 다시 확인'}
          </Button>
          <Button
            size="large"
            variant={blockedReason === null ? 'primary' : 'secondary'}
            disabled={blockedReason !== null}
            aria-describedby="publish-blocked"
            onClick={onRequestPublish}
          >
            공개 신청
          </Button>
        </div>
      )}
    </section>
  );
}

interface CheckRowProps {
  readonly check: VerifyCheck;
}

function CheckRow({ check }: CheckRowProps) {
  const { label, icon, className } = STATUS_VIEWS[check.status];
  return (
    <li className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-[11px] border-b border-line-row py-3.5">
      <Icon icon={icon} size={19} className={className} />
      <span>
        <strong className="block font-semibold text-ink">{check.result}</strong>
        <span className="text-caption">{check.description}</span>
      </span>
      <span className="text-caption font-semibold whitespace-nowrap text-ink">
        {label}
      </span>
    </li>
  );
}
