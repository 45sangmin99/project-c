'use client';

import type { AssistantReply, GreetingReply } from '@project-c/contracts';
import type { CompletedExample } from '@/lib/server/replays/assigned';
import { IconArrowUp, IconRefresh } from '@tabler/icons-react';
import Link from 'next/link';
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  createReplyTurn,
  MAX_INPUT_LENGTH,
} from '@/components/assistant/conversation';
import { ReplyCards } from '@/components/assistant/reply-cards';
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
import { usePractice } from './use-practice';
import { PracticeTrail } from './practice-trail';
import type { Goal } from './home-schema';
import { Mascot } from './mascot';

const MAX_GOAL_LENGTH = 1000;
const HOME_HINT = '내 홈에서는 이번 주 연습 현황을 볼 수 있어요.';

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

/** 아직 권할 것이 없으면 공개 풀이를 참고 예시로 함께 보여 준다. 본인의 연습 기록이 아니다. */
function addExample(
  greeting: GreetingReply | null,
  example: CompletedExample | undefined,
): GreetingReply | null {
  return greeting?.kind === 'ask' && example
    ? {
        ...greeting,
        link: {
          label: `참고 예시: ${example.client} 공개 풀이 재구성 · ${example.score} / ${example.maximum}`,
          href: example.href,
        },
      }
    : greeting;
}

function describeGoal({ company, role }: Goal): string {
  return [company, role].filter(Boolean).join(' ');
}

export function HomeAgent({ examples, owner, name, footer }: HomeAgentProps) {
  const { goal, updateGoal, detectGoal, surface, error, retry } =
    useHome(owner);
  const {
    input,
    setInput,
    turns,
    failure,
    isAsking,
    isSlow,
    ask,
    open,
    answerLocally,
  } = useAssistant();
  /** 몇 번째 말에서 목표를 정했는지 */
  const [goalNotes, setGoalNotes] = useState<Readonly<Record<number, string>>>(
    {},
  );
  const plan = usePractice(surface, owner, goal);
  const coach = useCoach(
    surface?.problems.map(({ id, state }) => id + state).join(),
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const lastQuestionRef = useRef<HTMLParagraphElement>(null);
  const hasConversation = turns.some(({ role }) => role === 'user');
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

  useEffect(() => {
    if (greetingText) {
      open(
        createReplyTurn(greetingText, {
          problems: suggested ? [suggested] : [],
        }),
      );
    }
  }, [greetingText, suggested, open]);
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
          <h1 className="visually-hidden">{name}님의 채용 과제 연습</h1>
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
        <div className={styles.panelBody}>
          {surface && (
            <PracticeTrail
              plan={plan}
              coach={coach}
              today={surface.today}
              clearGoal={() => updateGoal(undefined)}
            />
          )}
        </div>
        {footer}
      </section>
    </main>
  );
}
