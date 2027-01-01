import { IconPlayerRecordFilled, IconSettings } from '@tabler/icons-react';
import { useId, useRef, type ToggleEvent } from 'react';
import { useProctoring } from '../../proctoring/proctoring-session';
import { BrandMark } from '../../ui/brand-mark';
import { formatTime } from '../practice/api';
import { type Column, useConversation, useWork } from './ade-context';
import { TextButton } from './buttons';
import { HINTS } from './hints';
import { joinClasses } from './join-classes';
import { SettingsForm } from './settings-form';

const LOW_TIME_MS = 10 * 60_000;

interface HeaderProps {
  readonly remaining: number | null;
  readonly column: Column;
  readonly onColumn: (column: Column) => void;
}

export function Header({ remaining, column, onColumn }: HeaderProps) {
  const { problem, attempt, isBlocked, ask, hasChat } = useWork();
  const { unread } = useConversation();
  const views: readonly (readonly [Column, string])[] = [
    ['left', '문제'],
    ['center', '작업'],
    ['right', hasChat ? '채팅' : '파일'],
  ];
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-(--ade-line) bg-(--ade-side) px-4 max-md:px-2.5 max-md:py-2">
      <button
        type="button"
        aria-label="작업 공간 나가기"
        data-tip="작업 공간 나가기"
        onClick={() => ask({ type: 'exit' })}
        className="flex shrink-0 items-center gap-1.5 rounded-[8px]"
      >
        <span className="contents [[data-theme=dark]_&]:[&_img]:invert">
          <BrandMark size={20} />
        </span>
        <span className="text-(length:--ade-title) leading-none font-bold tracking-[-0.03em] max-md:hidden">
          Sphinx
        </span>
      </button>
      <span className="h-5 w-px bg-(--ade-line-strong) max-md:hidden" />
      <span className="shrink-0 text-(--ade-muted) max-md:hidden">
        {problem.client}
      </span>
      <h1 className="min-w-0 truncate text-(length:--ade-xl) font-semibold text-(--ade-ink) max-md:flex-1">
        {problem.title}
      </h1>
      <span className="flex-1 max-md:hidden" />
      <nav
        aria-label="보는 칸"
        className="flex gap-0.5 rounded-[10px] bg-(--ade-raise) p-0.5 max-md:order-9 max-md:w-full lg:hidden"
      >
        {views.map(([key, name]) => (
          <button
            key={key}
            type="button"
            aria-pressed={column === key}
            onClick={() => onColumn(key)}
            className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[8px] px-3 text-(length:--ade-m) whitespace-nowrap text-(--ade-muted) aria-pressed:bg-(--ade-bg) aria-pressed:font-medium aria-pressed:text-(--ade-ink)"
          >
            {name}
            {key === 'right' && <Unread count={unread} />}
          </button>
        ))}
      </nav>
      {attempt.trial ? (
        <TextButton look="line" onClick={() => ask({ type: 'exit' })}>
          저장 후 나가기
        </TextButton>
      ) : (
        <Recording />
      )}
      {remaining !== null && (
        <span
          role="timer"
          aria-label="남은 시간"
          className="flex shrink-0 items-baseline gap-2"
        >
          <span className="text-(length:--ade-m) text-(--ade-muted) max-md:hidden">
            남은 시간
          </span>
          <b
            className={joinClasses(
              'text-(length:--ade-xl) font-semibold tabular-nums',
              remaining <= LOW_TIME_MS && 'text-(--ade-del)',
            )}
          >
            {formatTime(remaining)}
          </b>
        </span>
      )}
      <SettingsButton />
      <TextButton
        look="solid"
        disabled={isBlocked}
        onClick={() => ask({ type: 'submit' })}
      >
        제출하기
      </TextButton>
    </header>
  );
}

export function Unread({ count }: { readonly count: number }) {
  return (
    count > 0 && (
      <span className="grid h-4.5 min-w-4.5 place-items-center rounded-[9px] bg-(--ade-alert) px-1 text-(length:--ade-xs) font-semibold text-[#ffffff]">
        <span className="visually-hidden">읽지 않은 메시지 </span>
        {count}
      </span>
    )
  );
}

function Recording() {
  const { active, streams } = useProctoring();
  if (!active) {
    return null;
  }
  // 연습은 카메라를 켜도 영상을 저장하지 않으므로 녹화한다고 적지 않는다.
  const isExam = active.mode === 'exam';
  const channels = [streams.camera && '카메라', streams.screen && '화면']
    .filter(Boolean)
    .join(', ');
  return (
    <span
      data-tip={isExam ? '녹화 중' : '감독 연습 중'}
      data-tip-text={
        isExam
          ? `${channels || '연결한 장치'}를 녹화하고 있습니다. 마이크 소리도 함께 남습니다.`
          : '실전처럼 확인만 하고 영상과 소리는 저장하지 않습니다.'
      }
      className="flex shrink-0 items-center gap-1.5 text-(length:--ade-m) text-(--ade-muted)"
    >
      <IconPlayerRecordFilled
        size={11}
        aria-hidden
        className={isExam ? 'text-(--ade-alert)' : 'text-(--ade-muted)'}
      />
      <span className="max-md:visually-hidden">
        {isExam ? '녹화 중' : '감독 연습 중'}
      </span>
    </span>
  );
}

function SettingsButton() {
  const id = useId();
  const owner = useRef<HTMLButtonElement>(null);
  function place(event: ToggleEvent<HTMLDivElement>) {
    const at = owner.current?.getBoundingClientRect();
    if (event.newState !== 'open' || !at) {
      return;
    }
    const node = event.currentTarget;
    node.style.top = at.bottom + 8 + 'px';
    node.style.left = Math.max(8, at.right - node.offsetWidth) + 'px';
  }
  return (
    <>
      <button
        ref={owner}
        type="button"
        popoverTarget={id}
        aria-label="설정"
        data-tip="설정"
        data-tip-text={HINTS.설정}
        className="grid size-7.5 shrink-0 place-items-center rounded-[8px] text-(--ade-muted) hover:bg-(--ade-hover) hover:text-(--ade-ink)"
      >
        <IconSettings size={17} aria-hidden />
      </button>
      <div
        id={id}
        popover="auto"
        aria-label="설정"
        onToggle={place}
        className="fixed inset-auto m-0 w-[min(340px,calc(100vw-16px))] rounded-[14px] border border-(--ade-line-strong) bg-(--ade-bg) p-4 text-(--ade-ink) shadow-(--ade-shadow)"
      >
        <SettingsForm />
      </div>
    </>
  );
}
