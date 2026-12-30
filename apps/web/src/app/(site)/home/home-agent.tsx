'use client';

import type { AssistantReply } from '@project-c/contracts';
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
import Link from 'next/link';
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MAX_INPUT_LENGTH } from '@/components/assistant/conversation';
import { ReplyCards } from '@/components/assistant/reply-cards';
import {
  sendsOnEnter,
  useAssistant,
} from '@/components/assistant/use-assistant';
import { Icon } from '@/components/ui/icon';
import styles from './home-agent.module.css';
import { useWorkspace } from './use-workspace';
import { PracticeSuggestion } from './practice-suggestion';
import { useCoach } from './use-coach';
import { usePractice } from './use-practice';
import { PracticeTrail } from './practice-trail';
import { WorkspaceWindow } from './workspace-window';
import { WorkspaceCalendar } from './workspace-calendar';
import { WorkspaceRecords } from './workspace-records';
import { type Goal, type Pane, windowTitles } from './home-schema';
import { Mascot } from './mascot';

const PANE_KINDS = [
  'calendar',
  'jobs',
  'history',
  'analysis',
  'problems',
] as const;
const MAX_GOAL_LENGTH = 1000;
const HOME_HINT =
  '입력칸 위의 버튼을 누르면 달력, 연습 기록, 연습 현황, 채용 공고, 문제 찾기를 볼 수 있어요.';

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

/** 내 홈에서 보여 줄 답. 목표를 정했는데 도우미가 거절하면 그 말은 빼고, 이미 있는 내 홈으로는 보내지 않는다. */
function adaptReply(
  reply: AssistantReply,
  hasGoalNote: boolean,
): AssistantReply | null {
  if (reply.page?.href === '/home') {
    return { ...reply, text: HOME_HINT, page: null };
  }
  const { start, results, jobs, problems, page } = reply;
  const isTextOnly =
    !start && !page && results.length + jobs.length + problems.length === 0;
  return hasGoalNote && isTextOnly ? null : reply;
}

function describeGoal({ company, role }: Goal): string {
  return [company, role].filter(Boolean).join(' ');
}

export function HomeAgent({ examples, owner, name, footer }: HomeAgentProps) {
  const {
    goal,
    updateGoal,
    detectGoal,
    surface,
    panes,
    desktop,
    error,
    retry,
    patch,
    open,
    focus,
    close,
  } = useWorkspace(owner);
  const { input, setInput, turns, failure, isAsking, isSlow, ask } =
    useAssistant();
  /** 몇 번째 말에서 목표를 정했는지 */
  const [goalNotes, setGoalNotes] = useState<Readonly<Record<number, string>>>(
    {},
  );
  const plan = usePractice(surface, owner, goal);
  const coach = useCoach(
    surface?.problems.map(({ id, state }) => id + state).join(),
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);
  function show(kind: Pane['kind'], date?: string) {
    open(kind, date);
    requestAnimationFrame(() =>
      desktop.current?.scrollIntoView({ block: 'nearest' }),
    );
  }
  const shortcuts = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const lastQuestionRef = useRef<HTMLParagraphElement>(null);
  const hasConversation = turns.length > 0;
  const lastQuestionIndex = turns.findLastIndex(({ role }) => role === 'user');

  useEffect(() => {
    // 답이 길어도 물어본 말과 답의 첫 줄부터 보이게 한다.
    const feed = feedRef.current;
    const question = lastQuestionRef.current;
    if (feed && question) {
      feed.scrollTop +=
        question.getBoundingClientRect().top - feed.getBoundingClientRect().top;
    }
  }, [turns]);

  async function send(text: string) {
    if (!surface || isAsking || !text.trim()) return;
    const index = turns.length;
    void ask(text);
    // 붙여넣은 공고는 목표를 밝힌 말이 아니다.
    if (text.trim().length > MAX_GOAL_LENGTH) return;
    const found = await detectGoal(text.trim());
    if (found)
      setGoalNotes((notes) => ({ ...notes, [index]: describeGoal(found) }));
  }

  return (
    <main
      data-agent-home=""
      className={`sphinx-page personal-home ${styles.home}`}
    >
      <section
        aria-label="도우미와 대화"
        className={styles.agent}
        data-chat={hasConversation}
      >
        {hasConversation && <Mascot typing={isAsking} />}
        <div ref={feedRef} className={styles.feed}>
          {!hasConversation && <Mascot typing={isAsking} />}
          {!hasConversation && surface ? (
            <PracticeSuggestion
              examples={examples}
              plan={plan}
              name={name}
              onFocus={() => inputRef.current?.focus()}
              onHistory={() => show('history')}
            />
          ) : (
            <h1 className="visually-hidden">{name}님의 채용 과제 연습</h1>
          )}
          <div role="log" aria-label="대화 기록" className={styles.messages}>
            {turns.map((turn, index) => {
              if (turn.role === 'assistant') {
                const reply = adaptReply(turn.reply, index - 1 in goalNotes);
                return (
                  reply && (
                    <div key={index} className={styles.answer}>
                      <p className={styles.reply}>{reply.text}</p>
                      <ReplyCards reply={reply} />
                    </div>
                  )
                );
              }
              return (
                <div key={index}>
                  <p
                    ref={
                      index === lastQuestionIndex ? lastQuestionRef : undefined
                    }
                    className={styles.question}
                  >
                    {turn.text}
                    {turn.posting &&
                      `\n붙여넣은 공고 ${turn.posting.length.toLocaleString()}자`}
                  </p>
                  {goalNotes[index] && (
                    <p className={styles.note}>
                      준비 목표를 ‘{goalNotes[index]}’로 정했어요.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {(isAsking || (!surface && !error)) && (
            <p role="status" className={styles.pending}>
              {!isAsking
                ? '내 홈을 불러오고 있어요.'
                : isSlow
                  ? '평소보다 오래 걸리고 있어요…'
                  : '답변을 준비하고 있어요.'}
            </p>
          )}
          {failure && (
            <p className={styles.failure} role="alert">
              {failure.message}{' '}
              {failure.needsLogin && (
                <Link href="/login?next=/home">로그인</Link>
              )}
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
                open(action);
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
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void send(input);
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (sendsOnEnter(event)) {
                event.preventDefault();
                void send(input);
              }
            }}
            aria-label="도우미에게 물어보기"
            placeholder={
              goal || plan.current || hasConversation
                ? '스핑크스에게 물어보세요'
                : '예) 토스 프로덕트 디자이너 준비 중이야'
            }
            rows={1}
            maxLength={MAX_INPUT_LENGTH}
            autoComplete="off"
          />
          <button
            type="submit"
            aria-label="질문 보내기"
            disabled={!surface || isAsking || !input.trim()}
          >
            <Icon icon={IconArrowUp} size={21} />
          </button>
        </form>
      </section>
      <section
        className={styles.results}
        aria-label="홈 정보"
        aria-busy={!surface && !error}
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
              onDate={(date) => show('calendar', date)}
              clearGoal={() => updateGoal(undefined)}
            />
          )}
          {surface &&
            PANE_KINDS.map((kind) => {
              const pane = panes.find((item) => item.kind === kind);
              if (!pane) return null;
              const { box, date, query, role } = pane;
              return (
                <WorkspaceWindow
                  key={kind}
                  kind={kind}
                  title={windowTitles[kind]}
                  box={box}
                  z={panes.indexOf(pane) + 1}
                  active={panes.at(-1) === pane}
                  onFocus={() => focus(kind)}
                  onClose={(keyboard) => {
                    close(kind);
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
                  ) : (
                    <WorkspaceRecords
                      examples={examples}
                      kind={kind}
                      surface={surface}
                      date={date}
                      query={query}
                      role={role}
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
