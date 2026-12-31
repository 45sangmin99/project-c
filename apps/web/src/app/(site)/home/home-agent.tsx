'use client';

import type { AssistantReply, GreetingReply } from '@project-c/contracts';
import type { CompletedExample } from '@/lib/server/replays/assigned';
import {
  IconArrowUp,
  IconDots,
  IconMessagePlus,
  IconPin,
  IconPinFilled,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  createContext,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import appear from '@/components/assistant/appear.module.css';
import {
  createReplyTurn,
  MAX_INPUT_LENGTH,
} from '@/components/assistant/conversation';
import {
  answerLocally,
  noteGoal,
  openConversation,
  resetConversation,
  setInput,
  setOpening,
  settleTurns,
} from '@/components/assistant/conversation-store';
import { ReplyCards } from '@/components/assistant/reply-cards';
import { TypingDots } from '@/components/assistant/typing-dots';
import {
  sendsOnEnter,
  useAssistant,
} from '@/components/assistant/use-assistant';
import { Icon } from '@/components/ui/icon';
import styles from './home-agent.module.css';
import { useHome } from './use-home';
import { GreetingChoices } from './greeting-choices';
import { useGreeting } from './use-greeting';
import { useCoach } from './use-coach';
import { samplePractice, SAMPLE_COACH } from './sample-practice';
import { personalPlan, usePractice } from './use-practice';
import { PracticeTrail } from './practice-trail';
import type { Goal } from './home-schema';
import { ChatCat } from './chat-cat';

const MAX_GOAL_LENGTH = 1000;
const HOME_HINT = '내 홈에서는 이번 달 연습 현황을 볼 수 있어요.';

interface HomeAgentProps {
  readonly children: ReactNode;
  readonly examples?: CompletedExample[];
  readonly owner: string;
  readonly name: string;
  readonly footer: ReactNode;
}

const PracticeContext = createContext<ComponentProps<
  typeof PracticeTrail
> | null>(null);

export function HomeOverview() {
  const practice = useContext(PracticeContext);
  if (
    process.env.NODE_ENV === 'development' &&
    typeof window !== 'undefined' &&
    practice &&
    !practice.plan.history?.length &&
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
    !practice.plan.rows.some(
      (row) => row.submitted || (row.state && row.state !== 'new'),
    ) &&
    !practice.coach
  ) {
    const plan = personalPlan(
      samplePractice(practice.today),
      [],
      practice.plan.goal,
    );
    return (
      <div className={styles.panelBody}>
        <PracticeTrail
          {...practice}
          sample
          plan={{ ...plan, job: practice.plan.job }}
          coach={SAMPLE_COACH}
        />
      </div>
    );
  }
  return (
    <div className={styles.panelBody}>
      {practice && <PracticeTrail {...practice} />}
    </div>
  );
}

/** 내 홈에서 보여 줄 답. 목표를 정했는데 도우미가 거절하면 그 말은 빼고, 이미 있는 내 홈으로는 보내지 않는다. */
function adaptReply(
  reply: AssistantReply,
  hasGoalNote: boolean,
  pathname: string,
): AssistantReply | null {
  if (pathname === '/home' && reply.page?.href === '/home') {
    return { ...reply, text: HOME_HINT, page: null };
  }
  const { start, results, jobs, problems, page } = reply;
  const isTextOnly =
    !start && !page && results.length + jobs.length + problems.length === 0;
  return hasGoalNote && isTextOnly ? null : reply;
}

/** 아직 권할 것이 없으면 공개 풀이 링크를 함께 보여 준다. 본인의 연습 기록이 아니다. */
function addExample(
  greeting: GreetingReply | null,
  example: CompletedExample | undefined,
): GreetingReply | null {
  return greeting?.kind === 'ask' && example
    ? {
        ...greeting,
        link: {
          label: `${example.client} 예시 풀이 · ${example.score} / ${example.maximum}`,
          href: example.href,
        },
      }
    : greeting;
}

function describeGoal({ company, role }: Goal): string {
  return [company, role].filter(Boolean).join(' ');
}

export function HomeAgent({
  children,
  examples,
  owner,
  name,
  footer,
}: HomeAgentProps) {
  const pathname = usePathname();
  const { goal, updateGoal, detectGoal, surface, error, retry } =
    useHome(owner);
  const {
    input,
    turns,
    settled,
    failure,
    isAsking,
    isSlow,
    hasConversation,
    followUps,
    ask,
  } = useAssistant();
  const plan = usePractice(surface, owner, goal);
  const coach = useCoach(
    surface?.problems.map(({ id, state }) => id + state).join(),
  );
  const [panel, setPanel] = useState<'closed' | 'open' | 'pinned'>('closed');
  const isOpen = panel !== 'closed';
  const isPinned = panel === 'pinned';
  const dockRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const lastQuestionRef = useRef<HTMLDivElement>(null);
  const opening = useGreeting({
    owner,
    today: surface?.today,
    goal,
    isTalking: hasConversation,
  });
  const greeting = addExample(opening.greeting, examples?.[0]);
  const greetingText = greeting?.text;
  const suggested = greeting?.problem;
  const lastQuestionIndex = turns.findLastIndex(({ role }) => role === 'user');

  function closePanel(): void {
    setPanel('closed');
    requestAnimationFrame(() =>
      triggerRef.current?.focus({ preventScroll: true }),
    );
  }

  useEffect(() => {
    setPanel((current) => (current === 'pinned' ? current : 'closed'));
  }, [pathname]);
  useLayoutEffect(() => {
    if (isOpen) {
      settleTurns();
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function onEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !event.isComposing) {
        closePanel();
      }
    }
    function onOutside(event: PointerEvent): void {
      if (
        !isPinned &&
        event.target instanceof Node &&
        !dockRef.current?.contains(event.target)
      ) {
        setPanel('closed');
      }
    }
    document.addEventListener('keydown', onEscape);
    document.addEventListener('pointerdown', onOutside, true);
    return () => {
      document.removeEventListener('keydown', onEscape);
      document.removeEventListener('pointerdown', onOutside, true);
    };
  }, [isOpen, isPinned]);
  useEffect(() => openConversation(owner), [owner]);
  useEffect(() => {
    if (greetingText && !hasConversation) {
      setOpening(
        createReplyTurn(greetingText, {
          problems: suggested ? [suggested] : [],
        }),
      );
    }
  }, [greetingText, suggested, hasConversation]);
  useEffect(() => {
    // 답이 길어도 물어본 말과 답의 첫 줄부터 보이게 한다.
    const feed = feedRef.current;
    const question = lastQuestionRef.current;
    if (isOpen && feed && question) {
      feed.scrollBy({
        top:
          question.getBoundingClientRect().top -
          feed.getBoundingClientRect().top,
        // 지난 대화를 다시 열 때는 스크롤이 움직이는 것을 보이지 않는다.
        behavior:
          settled < turns.length &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'smooth'
            : 'auto',
      });
    }
  }, [turns, settled, isOpen]);

  async function send(text: string) {
    if (!surface || isAsking || !text.trim()) return;
    void ask(text, goal);
    // 붙여넣은 공고는 목표를 밝힌 말이 아니다.
    if (text.trim().length > MAX_GOAL_LENGTH) return;
    const found = await detectGoal(text.trim());
    if (found) noteGoal(text.trim(), describeGoal(found));
  }

  return (
    <main
      data-agent-home=""
      className={`sphinx-page personal-home ${styles.home}`}
    >
      {pathname === '/home' && (
        <h1 className="visually-hidden">{name}님의 채용 과제 연습</h1>
      )}
      <section
        className={styles.results}
        aria-busy={pathname === '/home' && !surface && !error}
        aria-label={pathname.startsWith('/home') ? '홈 정보' : '문제 탐색'}
      >
        <PracticeContext
          value={
            surface
              ? {
                  plan,
                  coach,
                  today: surface.today,
                  clearGoal: () => updateGoal(undefined),
                }
              : null
          }
        >
          {pathname === '/home' && error ? (
            <div className={styles.homeError} role="alert">
              {error}
              <button type="button" onClick={retry}>
                <Icon icon={IconRefresh} size={16} />
                다시 시도
              </button>
            </div>
          ) : (
            children
          )}
        </PracticeContext>
      </section>
      <div ref={dockRef} className={styles.dock} data-open={isOpen}>
        <div className={styles.floating}>
          <button
            ref={triggerRef}
            type="button"
            className={styles.trigger}
            aria-label="스핑크스와 대화 열기"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            aria-controls="sphinx-home-chat"
            onClick={() => setPanel('open')}
          >
            <Icon icon={IconDots} size={20} />
          </button>
          <ChatCat open={isOpen} typing={isAsking} />
          <section
            role="dialog"
            id="sphinx-home-chat"
            aria-label="도우미와 대화"
            aria-hidden={!isOpen}
            className={styles.agent}
            data-chat={hasConversation}
            inert={!isOpen}
          >
            <div className={styles.toolbar}>
              <h2>스핑크스</h2>
              {hasConversation && (
                <button
                  type="button"
                  className={styles.fresh}
                  onClick={() => {
                    resetConversation();
                    inputRef.current?.focus();
                  }}
                >
                  <Icon icon={IconMessagePlus} size={17} />새 대화
                </button>
              )}
              <button
                type="button"
                aria-label="채팅창 고정"
                title={isPinned ? '채팅창 고정 해제' : '채팅창 고정'}
                aria-pressed={isPinned}
                onClick={() => setPanel(isPinned ? 'open' : 'pinned')}
              >
                <Icon icon={isPinned ? IconPinFilled : IconPin} size={20} />
              </button>
              <button
                type="button"
                aria-label="채팅창 닫기"
                title="채팅창 닫기"
                onClick={closePanel}
              >
                <Icon icon={IconX} size={21} />
              </button>
            </div>
            <div ref={feedRef} className={styles.feed}>
              <div
                role="log"
                aria-label="대화 기록"
                className={styles.messages}
              >
                {turns.map((turn, index) => {
                  if (turn.role === 'assistant') {
                    const question = turns[index - 1];
                    const reply = adaptReply(
                      turn.reply,
                      question?.role === 'user' && question.goal !== undefined,
                      pathname,
                    );
                    return (
                      reply && (
                        // 먼저 건네는 말이 바뀌면 새 말풍선으로 떠오르게 한다.
                        <div
                          key={index + turn.text}
                          className={`${styles.answer} ${index >= settled ? appear.appear : ''}`}
                        >
                          <p className={styles.reply}>{reply.text}</p>
                          <ReplyCards reply={reply} />
                        </div>
                      )
                    );
                  }
                  return (
                    <div
                      key={index}
                      ref={
                        index === lastQuestionIndex
                          ? lastQuestionRef
                          : undefined
                      }
                    >
                      <p
                        data-mine=""
                        className={`${styles.question} ${index >= settled ? appear.appear : ''}`}
                      >
                        {turn.text}
                        {turn.posting &&
                          `\n붙여넣은 공고 ${turn.posting.length.toLocaleString()}자`}
                      </p>
                      {turn.goal && (
                        <p className={styles.note}>
                          준비 목표를 ‘{turn.goal}’로 정했어요.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              {followUps.length > 0 && (
                <div
                  className={`${styles.choices} ${turns.length > settled ? appear.appear : ''}`}
                  data-late=""
                  role="group"
                  aria-label="이어서 묻기"
                >
                  {followUps.map((text) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => void ask(text, goal)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}
              {!hasConversation && greeting && (
                <GreetingChoices
                  greeting={greeting}
                  onStart={() =>
                    answerLocally(
                      '이 문제로 시작할래요',
                      createReplyTurn('이 문제로 연습을 시작할까요?', {
                        start: greeting.start,
                      }),
                    )
                  }
                  onJob={(role) => updateGoal({ role })}
                  onSkip={opening.skip}
                  onQuiet={() => {
                    opening.stayQuiet();
                    answerLocally(
                      '오늘은 괜찮아요',
                      createReplyTurn(
                        '알겠어요. 오늘은 먼저 권하지 않을게요. 필요할 때 말해 주세요.',
                      ),
                    );
                  }}
                />
              )}
              {(isAsking || (!hasConversation && !greeting && !error)) && (
                <p
                  role="status"
                  className={`${styles.pending} ${appear.appear}`}
                >
                  {isAsking ? (
                    <TypingDots isSlow={isSlow} />
                  ) : (
                    '내 홈을 불러오고 있어요.'
                  )}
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
        </div>
      </div>
      {footer}
    </main>
  );
}
