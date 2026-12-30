'use client';

import type { CompletedExample } from '@/lib/server/replays/assigned';
import {
  IconArrowUp,
  IconBriefcase,
  IconChartBar,
  IconCalendar,
  IconHistory,
  IconRefresh,
  IconSearch,
} from '@tabler/icons-react';
import Image from 'next/image';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/icon';
import styles from './home-agent.module.css';
import { HomeSurface } from './home-surface';
import { useWorkspace } from './use-workspace';
import { PracticeSuggestion } from './practice-suggestion';
import { useCoach } from './use-coach';
import { usePractice } from './use-practice';
import { PracticeTrail } from './practice-trail';
import { WorkspaceWindow } from './workspace-window';
import { WorkspaceCalendar } from './workspace-calendar';
import { WorkspaceRecords } from './workspace-records';
import { windowTitles } from './home-schema';
import cat from './musinsa-cat.png';

const SHORTCUTS = [
  { action: 'calendar', label: '달력', icon: IconCalendar },
  { action: 'history', label: '연습 기록', icon: IconHistory },
  { action: 'analysis', label: '연습 현황', icon: IconChartBar },
  { action: 'jobs', label: '채용 공고', icon: IconBriefcase },
  { action: 'problems', label: '문제 찾기', icon: IconSearch },
] as const;

interface HomeAgentProps {
  readonly examples?: CompletedExample[];
  readonly owner: string;
  readonly name: string;
  readonly footer: ReactNode;
}

function Mascot({ typing }: { readonly typing: boolean }) {
  return (
    <div className={styles.mascot} data-typing={typing} aria-hidden="true">
      <svg width="0" height="0">
        <defs>
          <filter id="home-headset" colorInterpolationFilters="sRGB">
            <feColorMatrix values="-0.933 1.933 0 0 0  -0.059 1.059 0 0 0  0.714 0.286 0 0 0  0 0 0 1 0" />
          </filter>
        </defs>
      </svg>
      <Image
        src={cat}
        alt=""
        loading="eager"
        sizes="222px"
        className={styles.headset}
      />
      <svg viewBox="0 0 1448 1086">
        <path d="M453 562Q505 517 555 555Q598 584 663 563L743 561Q792 588 848 547L938 560Q1016 669 1019 876H358Q372 673 453 562Z" />
        <path
          fill="#34412f"
          d="M292 878L349 750H1067L1120 878V916Q1120 948 1084 948H328Q292 948 292 916Z"
        />
        <path
          fill="#728565"
          d="M347 729Q353 710 379 710H1033Q1059 710 1065 729L1119 875Q1124 898 1097 898H315Q288 898 293 875Z"
        />
        {[0, 1, 2].map((row) => (
          <g
            key={row}
            transform={`translate(${376 - row * 17} ${727 + row * 52}) scale(${1 + row * 0.05} 1)`}
          >
            {Array.from({ length: 10 }, (_, key) => (
              <rect
                key={key}
                x={key * 67}
                width="57"
                height="40"
                rx="9"
                fill="#303d2c"
              />
            ))}
          </g>
        ))}
        <rect x="555" y="831" width="284" height="40" rx="10" fill="#303d2c" />
        <g className={styles.leftPaw}>
          <path d="M421 699C437 606 593 606 603 703L602 741Q595 803 542 782Q510 806 478 782Q417 798 421 733Z" />
          <path d="M478 782Q469 765 476 745M542 782Q535 766 541 745" />
        </g>
        <g className={styles.rightPaw}>
          <path d="M808 703C818 606 974 606 990 699L990 733Q994 798 933 782Q901 806 869 782Q816 803 809 741Z" />
          <path d="M933 782Q942 765 935 745M869 782Q876 766 870 745" />
        </g>
      </svg>
    </div>
  );
}

export function HomeAgent({ examples, owner, name, footer }: HomeAgentProps) {
  const [draft, setDraft] = useState('');
  const {
    goal,
    updateGoal,
    surface,
    panes,
    desktop,
    turns,
    currentQuestion,
    isLoading,
    error,
    setError,
    ask,
    retry,
    patch,
    apply,
    interact,
  } = useWorkspace(owner);
  const plan = usePractice(surface, owner, goal);
  const coach = useCoach(
    surface?.problems.map(({ id, state }) => id + state).join(),
  );
  const input = useRef<HTMLInputElement>(null);
  function openDate(date: string) {
    apply({ action: 'open', target: 'calendar', date });
    requestAnimationFrame(() =>
      desktop.current?.scrollIntoView({ block: 'nearest' }),
    );
  }
  const shortcuts = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const hasConversation = turns.length > 0 || !!currentQuestion;

  useEffect(() => {
    const feed = feedRef.current;
    if (feed && hasConversation) {
      feed.scrollTop = feed.scrollHeight;
    }
  }, [turns, isLoading, hasConversation]);

  return (
    <main
      data-agent-home=""
      className={`sphinx-page personal-home ${styles.home}`}
    >
      <section
        aria-label="라온과 대화"
        className={styles.agent}
        data-chat={hasConversation}
      >
        {hasConversation && <Mascot typing={isLoading} />}
        <div ref={feedRef} className={styles.feed}>
          {!hasConversation && <Mascot typing={isLoading} />}
          {!hasConversation && surface ? (
            <PracticeSuggestion
              examples={examples}
              plan={plan}
              name={name}
              onFocus={() => input.current?.focus()}
              onHistory={() => apply({ action: 'open', target: 'history' })}
            />
          ) : (
            <h1 className="visually-hidden">{name}님의 채용 과제 연습</h1>
          )}
          <div role="log" aria-label="대화 기록" className={styles.messages}>
            {turns.map((turn, index) => (
              <div key={index}>
                {turn.question && (
                  <p className={styles.question}>{turn.question}</p>
                )}
                {turn.reply && <p className={styles.reply}>{turn.reply}</p>}
              </div>
            ))}
            {(isLoading || error) && currentQuestion && (
              <p className={styles.question}>{currentQuestion}</p>
            )}
          </div>
          {isLoading && (
            <p role="status" className={styles.pending}>
              {currentQuestion
                ? '답변을 준비하고 있어요.'
                : '내 홈을 불러오고 있어요.'}
            </p>
          )}
          {error && (
            <div className={styles.failure} role="alert">
              {error}
              <button type="button" onClick={retry}>
                <Icon icon={IconRefresh} size={16} />
                다시 시도
              </button>
            </div>
          )}
        </div>
        <div ref={shortcuts} className={styles.shortcuts}>
          {SHORTCUTS.map(({ action, label, icon }) => (
            <button
              key={action}
              type="button"
              disabled={!surface}
              data-shortcut={action}
              onClick={(event) => {
                apply({ action: 'open', target: action });
                const keyboard = event.detail === 0;
                requestAnimationFrame(() => {
                  if (keyboard)
                    desktop.current
                      ?.querySelector<HTMLElement>(
                        '[data-window-title="' + action + '"]',
                      )
                      ?.focus({ preventScroll: true });
                  desktop.current?.scrollIntoView({ block: 'nearest' });
                });
              }}
            >
              <Icon icon={icon} size={16} />
              {label}
            </button>
          ))}
        </div>
        <form
          className={styles.composer}
          onSubmit={(event) => {
            event.preventDefault();
            if (surface && !isLoading && draft.trim()) {
              void ask(draft);
              setDraft('');
            }
          }}
        >
          <input
            ref={input}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="채용과 연습에 대해 질문"
            placeholder={
              goal || plan.current || hasConversation
                ? '스핑크스에게 물어보세요'
                : '예) 토스 프로덕트 디자이너 준비 중이야'
            }
            maxLength={1000}
            autoComplete="off"
          />
          <button
            type="submit"
            aria-label="질문 보내기"
            disabled={!surface || isLoading || !draft.trim()}
          >
            <Icon icon={IconArrowUp} size={21} />
          </button>
        </form>
      </section>
      <section
        className={styles.results}
        aria-label="홈 정보"
        aria-busy={isLoading}
      >
        <div
          className={styles.panelBody}
          ref={desktop}
          aria-label="작업 공간"
          role="group"
        >
          {surface && (
            <PracticeTrail
              plan={plan}
              coach={coach}
              today={surface.today}
              onDate={openDate}
              clearGoal={() => updateGoal(undefined)}
            />
          )}
          {surface &&
            Object.keys(windowTitles).map((key) => {
              const pane = panes.find((item) => item.kind === key);
              if (!pane) return null;
              const { kind, title, box, date, query, running } = pane;
              const focus = () => apply({ target: kind, action: 'focus' });
              return (
                <WorkspaceWindow
                  key={kind}
                  kind={kind}
                  title={title}
                  box={box}
                  z={panes.indexOf(pane) + 1}
                  active={panes.at(-1) === pane}
                  onFocus={focus}
                  onClose={(keyboard) => {
                    apply({ target: kind, action: 'close' });
                    if (keyboard) {
                      const opener =
                        shortcuts.current?.querySelector<HTMLButtonElement>(
                          '[data-shortcut="' + kind + '"]',
                        );
                      (
                        opener ?? shortcuts.current?.querySelector('button')
                      )?.focus();
                    }
                  }}
                  onBox={(next) => patch(kind, { box: next })}
                >
                  {kind === 'calendar' ? (
                    <WorkspaceCalendar
                      surface={surface}
                      date={date ?? surface.today}
                      onDate={(next) => patch(kind, { date: next })}
                    />
                  ) : kind === 'custom' ? (
                    <HomeSurface
                      running={running}
                      onFocus={focus}
                      onInteraction={(event) => void interact(pane, event)}
                      onError={() => setError('창의 내용을 표시하지 못했어요.')}
                    />
                  ) : (
                    <WorkspaceRecords
                      examples={examples}
                      kind={kind}
                      surface={surface}
                      date={date}
                      query={query}
                      role={pane.role}
                      onFilter={(next) => patch(kind, next)}
                    />
                  )}
                </WorkspaceWindow>
              );
            })}
        </div>
        {footer}
      </section>
    </main>
  );
}
