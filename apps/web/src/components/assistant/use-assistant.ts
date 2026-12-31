import { useRouter } from 'next/navigation';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { askAssistant, AssistantFailure } from './api';
import {
  createUserTurn,
  replaceOpening,
  toRequest,
  type Turn,
} from './conversation';

const SLOW_MS = 8_000;

/** 도우미와 나눈 대화. 오른쪽 아래 대화창과 내 홈이 함께 쓴다. */
export function useAssistant() {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const [failure, setFailure] = useState<AssistantFailure | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);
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

  /** 도우미가 먼저 건네는 말. 대화의 첫 줄이라 "그거 시작해줘"도 알아듣는다. */
  const open = useCallback((opening: Turn) => {
    setTurns((current) => replaceOpening(current, opening));
  }, []);

  /** 버튼처럼 답이 정해진 말은 서버에 묻지 않는다. */
  function answerLocally(text: string, reply: Turn): void {
    setTurns([...turns, createUserTurn(text), reply]);
  }

  return {
    input,
    setInput,
    turns,
    failure,
    isAsking,
    isSlow,
    ask,
    open,
    answerLocally,
  };
}

/** 한글을 조합하는 중의 Enter는 글자를 확정하는 것이라 보내지 않는다. */
export function sendsOnEnter(
  event: KeyboardEvent<HTMLTextAreaElement>,
): boolean {
  return (
    event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing
  );
}
