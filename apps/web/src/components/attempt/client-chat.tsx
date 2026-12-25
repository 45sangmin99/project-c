'use client';

import { IconArrowUp, IconInfoCircle, IconMessages } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import styles from './client-chat.module.css';
import studioStyles from './studio.module.css';

export interface ChatMessage {
  readonly id: string;
  readonly author: 'candidate' | 'client';
  readonly text: string;
}

const CONNECTION_LABELS = {
  ready: '대화할 수 있음',
  checking: '연결을 확인하고 있어요',
  waiting: '연결되지 않았어요',
} as const;

interface ClientChatProps {
  readonly client: string;
  readonly messages: readonly ChatMessage[];
  readonly connection: keyof typeof CONNECTION_LABELS;
  readonly isReplying: boolean;
  readonly onSend: (question: string) => void;
}

/** 추천 질문, 알아낸 조건의 개수, 놓친 조건은 보여 주지 않는다. 리포트에서만 알린다. */
export function ClientChat({
  client,
  messages,
  connection,
  isReplying,
  onSend,
}: ClientChatProps) {
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const canSend = draft.trim() !== '' && !isReplying && connection === 'ready';

  useEffect(() => {
    const log = logRef.current;
    log?.scrollTo({ top: log.scrollHeight });
  }, [messages, isReplying]);

  function send(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (canSend) {
      onSend(draft.trim());
      setDraft('');
    }
  }

  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 키라서 보내지 않는다.
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <aside className={studioStyles.chat} aria-label="고객 채팅">
      <div className={studioStyles.heading}>
        <Icon icon={IconMessages} size={19} />
        <h2>고객 채팅</h2>
      </div>
      <p className={styles.status} data-connection={connection}>
        {CONNECTION_LABELS[connection]}
      </p>
      <div ref={logRef} className={styles.log} role="log" tabIndex={0}>
        {messages.map((message) =>
          message.author === 'candidate' ? (
            <p key={message.id} className={styles.question}>
              {message.text}
            </p>
          ) : (
            <div key={message.id}>
              <div className={styles.sender}>
                <Avatar name={client} size={25} />
                {client}
              </div>
              <p>{message.text}</p>
            </div>
          ),
        )}
        {isReplying && (
          <p className={styles.pending}>답변을 작성하고 있어요…</p>
        )}
      </div>
      <div className={styles.bottom}>
        <form className={styles.composer} onSubmit={send}>
          <textarea
            rows={2}
            maxLength={2000}
            aria-label="고객에게 질문"
            placeholder="고객에게 물어보세요"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={sendOnEnter}
          />
          <div>
            Shift + Enter 줄바꿈
            <button
              type="submit"
              className={styles.send}
              aria-label="보내기"
              disabled={!canSend}
            >
              <Icon icon={IconArrowUp} />
            </button>
          </div>
        </form>
        <p className={styles.disclosure}>
          <Icon icon={IconInfoCircle} size={13} />
          고객은 AI입니다. 대화는 평가에 쓰입니다.
        </p>
      </div>
    </aside>
  );
}
