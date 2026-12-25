import { Fragment, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Mail, Folder, Hash, LockKeyhole, SendHorizontal } from 'lucide-react';
import { getOperatorReply } from '../../operator-reply';
import type { AppId } from './icons';
import type { Work } from './session';
import styles from './slack.module.css';

type SlackProps = {
  work: Work;
  elapsed?: number;
  isDirect: boolean;
  onDirect: (isDirect: boolean) => void;
  onChange: (changes: Partial<Work>) => void;
  onOpen: (id: AppId) => void;
};

type MessageProps = {
  sender?: '김운영' | '박지호' | '최수진' | '나';
  sentAt?: string;
  children: ReactNode;
};

const SHIFT_START = Date.parse('2026-12-23T18:20:00+09:00');
const FIRST_MESSAGE =
  '방금 동부 광산 건으로 메일 드렸어요. 루나 건은 제가 다시 보고 있어서 지금 물어보시면 바로 확인해 드릴 수 있어요.';
const TIME_ZONE = 'Asia/Seoul';

function Message({ sender = '김운영', sentAt, children }: MessageProps) {
  const date = sentAt ? new Date(sentAt) : null;
  return (
    <div className={styles.message}>
      <span aria-hidden="true" className={styles.avatar} data-sender={sender}>
        {sender[0]}
      </span>
      <div>
        <strong>{sender}</strong>
        {date && Number.isFinite(date.getTime()) && (
          <time
            dateTime={sentAt}
            title={date.toLocaleString('ko-KR', { timeZone: TIME_ZONE })}
          >
            {date.toLocaleTimeString('ko-KR', {
              hour: 'numeric',
              minute: '2-digit',
              timeZone: TIME_ZONE,
            })}
          </time>
        )}
        {children}
      </div>
    </div>
  );
}

export function Slack({
  work,
  elapsed = work.elapsed,
  onChange,
  onOpen,
  isDirect,
  onDirect,
}: SlackProps) {
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const log = logRef.current;
    if (log) {
      log.scrollTop = isDirect && !work.chat.length ? 0 : log.scrollHeight;
    }
  }, [isDirect, work.chat.length]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || work.submitted) {
      return;
    }
    const reply = getOperatorReply(
      question,
      work.chat.at(-1)?.reply ?? FIRST_MESSAGE,
    );
    const turn = {
      question,
      reply,
      sentAt: new Date(SHIFT_START + elapsed * 1000).toISOString(),
    };
    onChange({ chat: [...work.chat, turn] });
    setDraft('');
    inputRef.current?.focus();
  }

  return (
    <div className={styles.slack}>
      <div className={styles.layout}>
        <nav className={styles.sidebar} aria-label="Slack 대화">
          <b>라이브 운영팀</b>
          <span>채널</span>
          <button aria-pressed={!isDirect} onClick={() => onDirect(false)}>
            <Hash size={16} /> 신고-조사
          </button>
          <span>다이렉트 메시지</span>
          <button aria-pressed={isDirect} onClick={() => onDirect(true)}>
            <i aria-hidden="true" /> 김운영
          </button>
        </nav>
        <div className={styles.room}>
          <div className={styles.title}>
            {isDirect ? (
              <>
                <LockKeyhole size={15} /> 김운영 <span>라이브 운영팀</span>
              </>
            ) : (
              <>
                <Hash size={17} /> 신고-조사 <span>읽기 전용</span>
              </>
            )}
          </div>
          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            aria-label={isDirect ? '김운영과의 대화' : '신고 조사 채널'}
            className={styles.log}
          >
            <div className={styles.divider}>
              <span>12월 23일 수요일</span>
            </div>
            {isDirect ? (
              <>
                <Message sentAt="2026-12-23T18:16:00+09:00">
                  <p>{FIRST_MESSAGE}</p>
                </Message>
                <Message sentAt="2026-12-23T18:19:00+09:00">
                  <p>
                    아,{' '}
                    <button
                      className={styles.channelLink}
                      onClick={() => onDirect(false)}
                    >
                      #신고-조사
                    </button>
                    에 지호 님이 올려주신 파일에서 루나는 <code>U104</code>로
                    찾으시면 돼요.
                  </p>
                </Message>
                {work.chat.map((turn, index) => (
                  <Fragment key={index}>
                    <Message sender="나" sentAt={turn.sentAt}>
                      <p>{turn.question}</p>
                    </Message>
                    <Message sentAt={turn.sentAt}>
                      <p>{turn.reply}</p>
                    </Message>
                  </Fragment>
                ))}
              </>
            ) : (
              <>
                <Message sender="최수진" sentAt="2026-12-23T17:41:00+09:00">
                  <p>
                    야간조에 넘기기 전에 하나만 확인할게요. 오전에 거래가 두
                    줄씩 보인 건 내려받은 거래 기록에도 중복으로 잡혔나요?
                  </p>
                </Message>
                <Message sender="박지호" sentAt="2026-12-23T17:44:00+09:00">
                  <p>
                    거래소 목록에만 두 번 떴어요. 오전 11시 패치로 고쳤고 거래
                    원장과 잔액엔 영향 없습니다.
                  </p>
                </Message>
                <Message sentAt="2026-12-23T17:56:00+09:00">
                  <p>
                    루나 건은 제가 이어서 볼게요. 지금 열어 보신 분 있으면
                    저한테 DM 주세요.
                  </p>
                </Message>
                <Message sender="박지호" sentAt="2026-12-23T18:04:00+09:00">
                  <p>
                    <button
                      className={styles.channelLink}
                      onClick={() => onDirect(true)}
                    >
                      @김운영
                    </button>{' '}
                    부탁하신 계정 6개 기록 올렸어요. 오후 6시 기준입니다. 좌표
                    보실 때 쓰시라고 <code>map_spec.md</code>도 같이 넣었어요.
                  </p>
                  <div className={styles.links}>
                    <button onClick={() => onOpen('files')}>
                      <Folder size={16} />
                      동부 광산 조사 자료
                    </button>
                  </div>
                </Message>
                <Message sentAt="2026-12-23T18:13:00+09:00">
                  <p>
                    감사합니다! 사내 도구 담당자한테 방금 메일로 전달했어요.
                    조사 화면 관련해서는 제가 이야기할게요.
                  </p>
                  <div className={styles.links}>
                    <button onClick={() => onOpen('brief')}>
                      <Mail size={16} />
                      조사 도구 관련 메일
                    </button>
                  </div>
                </Message>
              </>
            )}
          </div>
          {!isDirect ? (
            <button className={styles.direct} onClick={() => onDirect(true)}>
              김운영 님에게 메시지 보내기
            </button>
          ) : work.submitted ? (
            <p className={styles.locked}>제출한 대화는 읽기 전용입니다.</p>
          ) : (
            <form onSubmit={send} className={styles.composer}>
              <textarea
                aria-label="김운영에게 메시지 보내기"
                ref={inputRef}
                placeholder="김운영 님에게 메시지 보내기"
                maxLength={2000}
                rows={2}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    event.nativeEvent.keyCode !== 229
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div>
                <span>Shift + Enter 줄바꿈</span>
                <button
                  type="submit"
                  title="전송 (Enter)"
                  aria-label="전송"
                  disabled={!draft.trim()}
                >
                  <SendHorizontal fill="currentColor" size={16} />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
