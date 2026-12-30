'use client';

import {
  IconArrowUp,
  IconMessageCircleSearch,
  IconX,
} from '@tabler/icons-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { askAssistant, AssistantFailure } from './api';
import {
  createUserTurn,
  MAX_INPUT_LENGTH,
  toRequest,
  type Turn,
} from './conversation';
import { ReplyCards } from './reply-cards';

const EXAMPLES = [
  '동시성 다루는 백엔드 과제 찾아줘',
  '모바일 문제 하나 골라서 시작해줘',
  '하던 문제 열어줘',
  '최근 제출 결과 보여줘',
  'AI 도구는 어떻게 연결해?',
];
const SLOW_MS = 8_000;

/** 문제를 찾고 사이트를 안내하는 대화창. 시험과 풀이 화면에는 두지 않는다. */
export function SiteAssistant() {
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const [failure, setFailure] = useState<AssistantFailure | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const lastQuestionRef = useRef<HTMLLIElement>(null);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const trigger = triggerRef.current;
    inputRef.current?.focus();
    function closeOnEscape(event: globalThis.KeyboardEvent): void {
      if (event.key === 'Escape' && !event.isComposing) {
        setIsOpen(false);
      }
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      // 닫힌 뒤 버튼이 다시 보일 때 초점을 돌려준다.
      requestAnimationFrame(() => trigger?.focus());
    };
  }, [isOpen]);
  useEffect(() => {
    // 답이 길어도 물어본 말과 답의 첫 줄부터 보이게 한다.
    lastQuestionRef.current?.scrollIntoView({ block: 'start' });
  }, [turns, isOpen]);
  useEffect(() => {
    if (!isAsking) {
      return;
    }
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isAsking]);

  // 소개 화면에는 두지 않는다. 내 홈에는 라온과 대화하는 자리가 이미 있다.
  if (pathname === '/' || pathname === '/home') {
    return null;
  }

  const lastQuestionIndex = turns.findLastIndex(({ role }) => role === 'user');

  async function ask(text: string): Promise<void> {
    if (isAsking || text.trim() === '') {
      return;
    }
    const asked = [...turns, createUserTurn(text)];
    const request = new AbortController();
    requestRef.current = request;
    setTurns(asked);
    setInput('');
    setFailure(null);
    setIsAsking(true);
    try {
      const reply = await askAssistant(toRequest(asked), request.signal);
      setTurns([...asked, { role: 'assistant', text: reply.text, reply }]);
      if (reply.page?.shouldOpen) {
        router.push(reply.page.href);
      }
    } catch (error) {
      if (request.signal.aborted) {
        return;
      }
      // 다시 보낼 수 있도록 물어본 말을 입력칸에 돌려놓는다.
      setTurns(turns);
      setInput(text);
      setFailure(
        error instanceof AssistantFailure
          ? error
          : new AssistantFailure('연결하지 못했어요. 다시 물어봐 주세요.'),
      );
    } finally {
      setIsAsking(false);
    }
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    void ask(input);
  }

  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이다.
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void ask(input);
    }
  }

  return (
    <div
      data-site-assistant=""
      className="sticky bottom-6 z-(--z-header) mr-6 mb-6 self-end max-md:mr-4 max-md:mb-4 max-md:bottom-4"
    >
      {isOpen && (
        <section
          role="dialog"
          aria-label="도우미"
          className="absolute right-0 bottom-0 flex h-[min(620px,calc(100dvh-240px))] w-[min(400px,calc(100vw-32px))] flex-col overflow-hidden rounded-window border border-line bg-surface shadow-dialog"
        >
          <header className="flex items-center justify-between border-b border-line py-2.5 pr-2.5 pl-5">
            <h2 className="title-panel text-ink">도우미</h2>
            <IconButton label="닫기" onClick={() => setIsOpen(false)}>
              <Icon icon={IconX} size={20} />
            </IconButton>
          </header>

          <div
            role="log"
            aria-label="대화"
            aria-busy={isAsking}
            className="flex-1 overflow-y-auto overscroll-contain px-5 py-4"
          >
            {turns.length === 0 && (
              <>
                <p className="text-reading text-body">
                  풀 문제를 찾고, 연습을 시작하고, 제출 결과를 볼 수 있어요.
                  채용 공고를 통째로 붙여넣어도 돼요.
                </p>
                <ul className="mt-3.5 grid justify-items-start gap-2">
                  {EXAMPLES.map((example) => (
                    <li key={example}>
                      <button
                        type="button"
                        disabled={isAsking}
                        onClick={() => void ask(example)}
                        className="text-chat rounded-control border border-control-border px-3 py-1.5 text-left text-ink hover:border-control-border-hover hover:bg-soft"
                      >
                        {example}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ol className="grid gap-4">
              {turns.map((turn, index) =>
                turn.role === 'user' ? (
                  <li
                    key={index}
                    ref={
                      index === lastQuestionIndex ? lastQuestionRef : undefined
                    }
                    className="text-chat scroll-mt-4 max-w-[85%] justify-self-end rounded-panel bg-blue-bg px-3.5 py-2 break-words whitespace-pre-wrap text-ink"
                  >
                    {turn.text}
                    {turn.posting && (
                      <span className="text-caption block text-muted">
                        붙여넣은 공고 {turn.posting.length.toLocaleString()}자
                      </span>
                    )}
                  </li>
                ) : (
                  <li key={index} className="min-w-0">
                    <p className="text-reading break-words text-ink">
                      {turn.text}
                    </p>
                    <ReplyCards reply={turn.reply} />
                  </li>
                ),
              )}
            </ol>
            {isAsking && (
              <p role="status" className="text-chat mt-4 text-muted">
                {isSlow ? '평소보다 오래 걸리고 있어요…' : '찾고 있어요…'}
              </p>
            )}
            {failure && (
              <p role="alert" className="text-chat mt-4 text-red-ink">
                {failure.message}{' '}
                {failure.needsLogin && (
                  <Link
                    href={`/login?${new URLSearchParams({ next: pathname })}`}
                    className="underline"
                  >
                    로그인
                  </Link>
                )}
              </p>
            )}
          </div>

          <form
            onSubmit={submit}
            className="flex items-end gap-2 border-t border-line p-3"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={sendOnEnter}
              aria-label="도우미에게 물어보기"
              placeholder="어떤 문제를 찾으세요?"
              rows={1}
              maxLength={MAX_INPUT_LENGTH}
              className="text-reading font-sans field-sizing-content max-h-32 min-h-10 flex-1 resize-none rounded-control border border-input-border bg-surface px-3 py-1.5 text-ink"
            />
            <button
              type="submit"
              aria-label="보내기"
              disabled={isAsking || input.trim() === ''}
              className="grid size-10 shrink-0 place-items-center rounded-control bg-ink text-on-fill disabled:opacity-35"
            >
              <Icon icon={IconArrowUp} size={20} />
            </button>
          </form>
        </section>
      )}
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        className={`label-button items-center gap-2 rounded-window bg-ink px-4 py-3 text-on-fill shadow-menu ${isOpen ? 'invisible flex' : 'flex'}`}
      >
        <Icon icon={IconMessageCircleSearch} size={20} />
        도우미
      </button>
    </div>
  );
}
