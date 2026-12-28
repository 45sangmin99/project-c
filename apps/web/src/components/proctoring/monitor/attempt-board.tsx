'use client';

import type { AttemptIssue, MonitoredAttempts } from '@project-c/contracts';
import {
  IconAppWindow,
  IconCircleCheck,
  IconDeviceMobileOff,
  IconDevicesPlus,
  IconDoorExit,
  IconUserOff,
  IconVideoOff,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AttemptStatus } from '../../attempt/attempt-status';
import { Chip, type ChipTone } from '../../ui/chip';
import { DataTable } from '../../ui/data-table';
import { findMonitoredAttempts } from '../proctoring-api';
import { RECORDING_ANCHOR } from '../recording-anchor';
import {
  type BoardApplicant,
  type BoardRow,
  createBoardRows,
  describeBoard,
  describeLastFlag,
  describeTime,
} from './board-rows';

/** 영상 조각이 오는 간격과 같다. 더 자주 읽어도 달라지는 것이 적다. */
const REFRESH_MS = 10_000;

const ISSUES: Readonly<
  Record<
    AttemptIssue,
    {
      readonly label: string;
      readonly icon: TablerIcon;
      readonly tone: ChipTone;
    }
  >
> = {
  'computer-lost': {
    label: '화면·웹캠 끊김',
    icon: IconVideoOff,
    tone: 'failed',
  },
  'phone-lost': {
    label: '휴대폰 끊김',
    icon: IconDeviceMobileOff,
    tone: 'warning',
  },
  'phone-camera-off': {
    label: '휴대폰 카메라 꺼짐',
    icon: IconDeviceMobileOff,
    tone: 'warning',
  },
  'monitor-added': {
    label: '모니터 추가',
    icon: IconDevicesPlus,
    tone: 'warning',
  },
  'window-left': {
    label: '작업 화면 벗어남',
    icon: IconAppWindow,
    tone: 'warning',
  },
  'no-face': { label: '얼굴 안 보임', icon: IconUserOff, tone: 'warning' },
};

interface AttemptBoardProps {
  readonly examId: string;
  readonly timeLimitMinutes: number;
  readonly applicants: readonly BoardApplicant[];
}

/** 응시자마다 한 줄씩 지금의 상태를 보여 준다. 영상은 지원자 상세 화면에서 본다. */
export function AttemptBoard({
  examId,
  timeLimitMinutes,
  applicants,
}: AttemptBoardProps) {
  const [latest, setLatest] = useState<MonitoredAttempts | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh(): Promise<void> {
      try {
        const next = await findMonitoredAttempts(
          applicants.map(({ inviteToken }) => inviteToken),
        );
        if (isCurrent) {
          setLatest(next);
          setHasFailed(false);
        }
      } catch {
        // 로그인이 만료되었으면 ReviewerGate가 비밀번호를 다시 묻는다. 그 밖에는 보던 것을 두고 다시 읽는다.
        if (isCurrent) {
          setHasFailed(true);
        }
      }
      if (isCurrent) {
        timer = setTimeout(start, REFRESH_MS);
      }
    }
    function start(): void {
      refresh().catch(reportError);
    }
    start();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [applicants]);

  if (!latest) {
    return (
      <p role="status" className="text-chat mt-[34px]">
        {hasFailed
          ? '응시 현황을 불러오지 못했습니다. 저절로 다시 불러옵니다.'
          : '응시 현황을 불러오고 있습니다.'}
      </p>
    );
  }
  const rows = createBoardRows(applicants, latest.attempts);
  const readAt = new Date(latest.serverTime).toLocaleTimeString('ko-KR');
  return (
    <>
      <p
        role="status"
        className="mt-[34px] text-[2rem] leading-[1.32] font-[780] tracking-[-0.045em] text-ink max-md:text-[1.6875rem]"
      >
        {describeBoard(rows)}
      </p>
      <p
        className={hasFailed ? 'text-cell mt-1.5 text-red' : 'text-cell mt-1.5'}
      >
        {hasFailed
          ? `새로 읽지 못했습니다. ${readAt}의 현황입니다.`
          : `10초마다 저절로 새로 읽습니다. ${readAt} 기준`}
      </p>
      <div className="mt-6">
        <DataTable caption="지원자별 응시 현황">
          <thead>
            <tr>
              <th scope="col">지원자</th>
              <th scope="col">상태</th>
              <th scope="col">지금 문제</th>
              <th scope="col">의심 장면</th>
              <th scope="col">시간</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Row
                key={row.applicant.id}
                row={row}
                href={`/company/exams/${examId}/applicants/${row.applicant.id}#${RECORDING_ANCHOR}`}
                serverTime={latest.serverTime}
                timeLimitMinutes={timeLimitMinutes}
              />
            ))}
          </tbody>
        </DataTable>
      </div>
      <p className="text-chat mt-3.5">
        의심 장면은 부정행위라는 뜻이 아닙니다. 이름을 누르면 영상과 장면을 볼
        수 있습니다.
      </p>
    </>
  );
}

interface RowProps {
  readonly row: BoardRow;
  readonly href: string;
  readonly serverTime: string;
  readonly timeLimitMinutes: number;
}

function Row({
  row: { applicant, attempt },
  href,
  serverTime,
  timeLimitMinutes,
}: RowProps) {
  return (
    <tr>
      <td>
        <Link href={href} className="hover:text-blue-hover">
          <strong>{applicant.name}</strong>
        </Link>
      </td>
      <td>
        <State applicant={applicant} attempt={attempt} />
      </td>
      <td>
        {attempt?.state === 'in-progress' &&
          (attempt.issues.length === 0 ? (
            <span className="text-muted">없음</span>
          ) : (
            <span className="flex flex-wrap gap-1.5">
              {attempt.issues.map((issue) => (
                <Chip
                  key={issue}
                  icon={ISSUES[issue].icon}
                  tone={ISSUES[issue].tone}
                >
                  {ISSUES[issue].label}
                </Chip>
              ))}
            </span>
          ))}
      </td>
      <td className="tabular-nums">
        {attempt?.startedAt &&
          (attempt.lastFlag ? (
            <>
              <span className="font-semibold text-ink">
                {attempt.flagCount}개
              </span>{' '}
              <span className="text-muted">
                {describeLastFlag(attempt.lastFlag, serverTime)}
              </span>
            </>
          ) : (
            <span className="text-muted">없음</span>
          ))}
      </td>
      <td className="tabular-nums">
        {attempt && describeTime(attempt, serverTime, timeLimitMinutes)}
      </td>
    </tr>
  );
}

function State({ applicant, attempt }: BoardRow) {
  switch (attempt?.state) {
    case undefined:
      return <AttemptStatus state={applicant.state} />;
    case 'preparing':
    case 'in-progress':
      return <AttemptStatus state={attempt.state} />;
    case 'left':
      return (
        <Chip icon={IconDoorExit} tone="warning">
          끝내지 않고 나감
        </Chip>
      );
    case 'ended':
      return (
        <Chip icon={IconCircleCheck} tone="done">
          응시 끝남
        </Chip>
      );
    default:
      throw new Error('처리하지 않은 상태');
  }
}
