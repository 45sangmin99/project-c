'use client';

import type {
  AttemptIssueType,
  MonitoredAttempt,
  MonitorMessage,
} from '@project-c/contracts';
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
import { memo, useEffect, useRef, useState } from 'react';
import { AttemptStatus } from '../../attempt/attempt-status';
import { Chip, type ChipTone } from '../../ui/chip';
import { DataTable } from '../../ui/data-table';
import { Tabs } from '../../ui/tabs';
import { SCENE_ICONS } from '../flags/scene-icons';
import { RECORDING_ANCHOR } from '../recording-anchor';
import {
  type BoardApplicant,
  type BoardFilter,
  type BoardRow,
  createBoardRows,
  describeBoard,
  describeLastFlag,
  describeSince,
  describeTime,
  keepOrder,
  matchesFilter,
} from './board-rows';
import { describeScenes, getPriority, sortScenes } from './scene-priority';
import { watchAttempts } from './watch-attempts';

/** 이어지는 문제가 없는 줄은 이 간격으로만 다시 그린다. 응시자가 많아도 화면이 느려지지 않게 한다. */
const CALM_ROW_MS = 10_000;

/** 끊긴 것은 의심이 아니므로 눈에 띄지 않게 둔다. */
const ISSUES: Readonly<
  Record<
    AttemptIssueType,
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
    tone: 'neutral',
  },
  'phone-lost': {
    label: '휴대폰 끊김',
    icon: IconDeviceMobileOff,
    tone: 'neutral',
  },
  'phone-camera-off': {
    label: '휴대폰 카메라 꺼짐',
    icon: IconDeviceMobileOff,
    tone: 'neutral',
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

const FILTERS: readonly { value: BoardFilter; label: string; empty: string }[] =
  [
    {
      value: 'suspicious',
      label: '확인할 것',
      empty: '확인할 장면이 없습니다. 새로 생기면 바로 여기에 나옵니다.',
    },
    {
      value: 'in-progress',
      label: '응시 중',
      empty: '지금 응시 중인 지원자가 없습니다.',
    },
    {
      value: 'connection',
      label: '연결 문제',
      empty: '연결이 끊긴 지원자가 없습니다.',
    },
    { value: 'all', label: '전체', empty: '지원자가 없습니다.' },
  ];

interface AttemptBoardProps {
  readonly examId: string;
  readonly timeLimitMinutes: number;
  readonly applicants: readonly BoardApplicant[];
}

interface Board {
  /** 초대 토큰마다 마지막으로 받은 상태 */
  readonly attempts: ReadonlyMap<string, MonitoredAttempt>;
  /** 마지막 소식을 만든 때의 서버 시각 */
  readonly serverMs: number;
  /** 그 소식을 받은 때. 이 컴퓨터의 시계가 틀려도 지난 시간을 잴 수 있다. */
  readonly receivedAt: number;
  readonly isConnected: boolean;
}

function applyMessage(board: Board | null, message: MonitorMessage): Board {
  const received = {
    serverMs: Date.parse(message.serverTime),
    receivedAt: performance.now(),
    isConnected: true,
  };
  if (message.type === 'alive') {
    return { attempts: board?.attempts ?? new Map(), ...received };
  }
  const attempts = new Map(
    message.type === 'changes' ? board?.attempts : undefined,
  );
  message.attempts.forEach((attempt) =>
    attempts.set(attempt.inviteToken, attempt),
  );
  return { attempts, ...received };
}

/** 판단하지 않은 의심 장면이 있는 응시자부터 보여 준다. 영상은 지원자 상세 화면에서 본다. */
export function AttemptBoard({
  examId,
  timeLimitMinutes,
  applicants,
}: AttemptBoardProps) {
  const [board, setBoard] = useState<Board | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  /** 줄을 누르려는 동안에는 순서를 바꾸지 않는다. */
  const [isHeld, setIsHeld] = useState(false);
  const [filter, setFilter] = useState<BoardFilter>('suspicious');
  const orderRef = useRef<readonly string[]>([]);
  useEverySecond();

  useEffect(
    () =>
      watchAttempts(
        applicants.map(({ inviteToken }) => inviteToken),
        {
          onMessage: (message) =>
            setBoard((previous) => applyMessage(previous, message)),
          onDisconnected: () => {
            setHasFailed(true);
            setBoard(
              (previous) => previous && { ...previous, isConnected: false },
            );
          },
        },
      ),
    [applicants],
  );

  const sorted = createBoardRows(applicants, [
    ...(board?.attempts.values() ?? []),
  ]);
  const rows = isHeld ? keepOrder(sorted, orderRef.current) : sorted;
  const shown = rows.filter((row) => matchesFilter(row, filter));
  useEffect(() => {
    orderRef.current = rows.map(({ applicant }) => applicant.id);
  });

  if (!board) {
    return (
      <p role="status" className="text-chat mt-[34px]">
        {hasFailed
          ? '응시 현황을 불러오지 못했습니다. 저절로 다시 연결합니다.'
          : '응시 현황을 불러오고 있습니다.'}
      </p>
    );
  }
  const { serverMs, receivedAt, isConnected } = board;
  const readAt = new Date(serverMs).toLocaleTimeString('ko-KR');
  // 끊겨 있는 동안에는 시간이 흐르는 것처럼 보이지 않게 마지막 소식에 멈춰 둔다.
  const nowMs = isConnected
    ? serverMs + performance.now() - receivedAt
    : serverMs;
  return (
    <>
      <p
        role="status"
        className="mt-[34px] text-[2rem] leading-[1.32] font-[780] tracking-[-0.045em] text-ink max-md:text-[1.6875rem]"
      >
        {describeBoard(rows)}
      </p>
      <p
        role="status"
        className={
          isConnected ? 'text-cell mt-1.5' : 'text-cell mt-1.5 text-red'
        }
      >
        {isConnected
          ? '바뀌면 바로 보입니다.'
          : `연결이 끊겼습니다. ${readAt}의 현황이고, 저절로 다시 연결합니다.`}
      </p>
      <div className="mt-6">
        <Tabs
          label="볼 지원자"
          variant="chips"
          value={filter}
          options={FILTERS.map(({ value, label }) => ({
            value,
            label,
            count: rows.filter((row) => matchesFilter(row, value)).length,
          }))}
          onChange={setFilter}
        />
      </div>
      <div
        className="mt-4"
        onPointerEnter={() => setIsHeld(true)}
        onPointerLeave={() => setIsHeld(false)}
        onFocus={() => setIsHeld(true)}
        onBlur={() => setIsHeld(false)}
      >
        <DataTable caption="지원자별 응시 현황">
          <thead>
            <tr>
              <th scope="col">지원자</th>
              <th scope="col">확인할 장면</th>
              <th scope="col">지금 문제</th>
              <th scope="col">상태</th>
              <th scope="col">시간</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ applicant, attempt }) => (
              <Row
                key={applicant.id}
                applicant={applicant}
                attempt={attempt}
                href={`/company/exams/${examId}/applicants/${applicant.id}#${RECORDING_ANCHOR}`}
                nowMs={
                  attempt?.issues.length
                    ? Math.floor(nowMs / 1000) * 1000
                    : Math.floor(nowMs / CALM_ROW_MS) * CALM_ROW_MS
                }
                timeLimitMinutes={timeLimitMinutes}
              />
            ))}
          </tbody>
        </DataTable>
        {shown.length === 0 && (
          <p className="text-chat py-6 text-center">
            {FILTERS.find(({ value }) => value === filter)?.empty}
          </p>
        )}
      </div>
      <p className="text-chat mt-3.5">
        의심 장면은 부정행위라는 뜻이 아닙니다. 이름을 누르면 영상을 보고 판단할
        수 있고, 모두 판단한 지원자는 ‘확인할 것’에서 빠집니다.
      </p>
    </>
  );
}

function useEverySecond(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, []);
}

interface RowProps extends BoardRow {
  readonly href: string;
  readonly nowMs: number;
  readonly timeLimitMinutes: number;
}

const Row = memo(function Row({
  applicant,
  attempt,
  href,
  nowMs,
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
        {attempt?.startedAt && <Scenes attempt={attempt} nowMs={nowMs} />}
      </td>
      <td>
        {attempt?.state === 'in-progress' &&
          (attempt.issues.length === 0 ? (
            <span className="text-muted">없음</span>
          ) : (
            <span className="flex flex-wrap gap-1.5">
              {attempt.issues.map((issue) => {
                const { label, icon, tone } = ISSUES[issue.type];
                const since = describeSince(issue, nowMs);
                return (
                  <Chip key={issue.type} icon={icon} tone={tone}>
                    {since === null ? label : `${label} ${since}`}
                  </Chip>
                );
              })}
            </span>
          ))}
      </td>
      <td>
        <State applicant={applicant} attempt={attempt} />
      </td>
      <td className="tabular-nums">
        {attempt && describeTime(attempt, nowMs, timeLimitMinutes)}
      </td>
    </tr>
  );
});

interface ScenesProps {
  readonly attempt: MonitoredAttempt;
  readonly nowMs: number;
}

/** 판단하지 않은 장면을 종류마다 적는다. 먼저 볼 것만 색을 넣는다. */
function Scenes({ attempt, nowMs }: ScenesProps) {
  const { unjudgedScenes, flagCount, lastFlag, areFilesClosed } = attempt;
  if (unjudgedScenes.length === 0) {
    return (
      <span className="text-muted">
        {flagCount === 0
          ? '없음'
          : areFilesClosed
            ? '영상 폐기됨'
            : '모두 확인함'}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {sortScenes(unjudgedScenes).map((scenes) => (
        <Chip
          key={scenes.type}
          icon={SCENE_ICONS[scenes.type]}
          tone={getPriority(scenes) === 'first' ? 'warning' : 'neutral'}
        >
          {describeScenes(scenes)}
        </Chip>
      ))}
      {attempt.state === 'in-progress' && lastFlag && (
        <span className="ml-1 text-muted tabular-nums">
          마지막 {describeLastFlag(lastFlag, nowMs)}
        </span>
      )}
    </span>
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
