import type { AssistantRequest } from '@project-c/contracts';
import { useRouter } from 'next/navigation';
import {
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { hasQuestion } from './conversation';
import {
  askConversation,
  getConversation,
  getServerConversation,
  subscribe,
} from './conversation-store';

const SLOW_MS = 8_000;

/** 도우미와 나눈 대화. 오른쪽 아래 대화창과 내 홈이 같은 대화를 이어 간다. */
export function useAssistant() {
  const router = useRouter();
  const { turns, input, failure, isAsking, settled } = useSyncExternalStore(
    subscribe,
    getConversation,
    getServerConversation,
  );
  const [isSlow, setIsSlow] = useState(false);
  const isMounted = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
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

  async function ask(
    text: string,
    goal?: AssistantRequest['goal'],
  ): Promise<void> {
    const reply = await askConversation(text, goal);
    // 답을 기다리다 다른 화면으로 갔으면 답만 남기고 화면은 옮기지 않는다.
    if (reply?.page?.shouldOpen && isMounted.current) {
      router.push(reply.page.href);
    }
  }

  const last = turns.at(-1);
  return {
    /** 마지막 답에 이어서 할 만한 말. 지난 답의 것은 보이지 않는다. */
    followUps: last?.role === 'assistant' ? last.reply.followUps : [],
    turns,
    settled,
    input,
    failure,
    isAsking,
    isSlow,
    hasConversation: hasQuestion(turns),
    ask,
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
