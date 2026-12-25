import { Fragment, useEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent, KeyboardEvent } from 'react';
import {
  ArrowUp,
  ArrowUpLeft,
  ChartNoAxesColumn,
  Compass,
  FolderClosed,
  PanelsTopLeft,
  Paperclip,
  Plus,
  X,
} from 'lucide-react';
import { APPS, SYMBOLS } from './icons';
import type { AppId, AssistantId } from './icons';
import { respondToRequest } from './scenario';
import type { Scenario } from './scenario';
import type { Work } from './session';
import styles from './conversation.module.css';

type ConversationProps = {
  channel: AssistantId;
  work: Work;
  scenario: Scenario;
  attachment: string | null;
  onAttach: (file: string | null) => void;
  onChange: (changes: Partial<Work>) => void;
  onOpen: (id: AppId) => void;
};

export function Conversation({
  channel,
  work,
  scenario,
  attachment,
  onAttach,
  onChange,
  onOpen,
}: ConversationProps) {
  const turns = work[channel];
  const [draft, setDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recipient = APPS[channel];
  const Icon = SYMBOLS[channel];
  const isClaude = channel === 'claude';
  const examples = [
    { icon: ChartNoAxesColumn, text: '계정별 기록을 요약해 줘' },
    {
      icon: PanelsTopLeft,
      text: work.source
        ? '신고 건수 순으로 정렬해 줘'
        : '신고 조사 웹앱을 만들어 줘',
    },
  ];

  useEffect(() => {
    const log = logRef.current;
    if (log && turns.length) {
      log.scrollTop = log.scrollHeight;
    }
  }, [turns.length]);

  function attach(file: string) {
    if (
      !work.submitted &&
      scenario.resources.some((resource) => resource.file === file)
    ) {
      onAttach(file);
      inputRef.current?.focus();
    }
  }

  function dropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    attach(event.dataTransfer.getData('text/plain'));
  }

  function fillDraft(text: string) {
    setDraft(text);
    inputRef.current?.focus();
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || work.submitted) {
      return;
    }
    const response = respondToRequest({
      question,
      attachment: attachment ?? undefined,
      source: work.source,
      scenario,
    });
    const turn = {
      question,
      reply: response.text,
      attachment: attachment ?? undefined,
    };
    onChange({
      [channel]: [...turns, turn],
      ...(response.source && {
        source: response.source,
        preview: response.source,
      }),
    });
    setDraft('');
    onAttach(null);
    if (response.source) {
      onOpen('browser');
    } else {
      inputRef.current?.focus();
    }
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      event.nativeEvent.keyCode !== 229
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <div
      className={styles.panel}
      data-channel={channel}
      data-dragging={isDragging}
      onDragOver={(event) => {
        if (
          !work.submitted &&
          event.dataTransfer.types.includes('text/plain')
        ) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setIsDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (!(
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )) {
          setIsDragging(false);
        }
      }}
      onDrop={dropFile}
    >
      <div className={styles.project}>
        <FolderClosed size={15} />
        게임 어뷰징 조사 도구
        {work.preview && (
          <button
            type="button"
            aria-label="Safari에서 조사 도구 열기"
            onClick={() => onOpen('browser')}
          >
            <Compass size={15} />
            미리보기
          </button>
        )}
      </div>

      <div
        ref={logRef}
        role="log"
        aria-label={recipient + ' 대화'}
        aria-live="polite"
        className={styles.log}
      >
        {!turns.length && (
          <div className={styles.intro}>
            <Icon size={36} />
            <h2>
              {isClaude ? '무엇을 도와드릴까요?' : '어떤 작업을 시작할까요?'}
            </h2>
            {!work.submitted && !draft && !attachment && (
              <div className={styles.examples}>
                {examples.map(({ icon: ExampleIcon, text }) => (
                  <button key={text} onClick={() => fillDraft(text)}>
                    <ExampleIcon size={16} />
                    {text}
                    <ArrowUpLeft size={14} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {turns.map((turn, index) => (
          <Fragment key={index}>
            <p className={styles.outgoing}>
              {turn.attachment && (
                <span className={styles.sentFile}>
                  <Paperclip size={13} />
                  {turn.attachment}
                </span>
              )}
              {turn.question}
            </p>
            <div className={styles.byline}>
              <Icon size={17} />
              {recipient}
            </div>
            <p>{turn.reply}</p>
          </Fragment>
        ))}
      </div>

      <form className={styles.composer} onSubmit={send}>
        {attachment && (
          <button
            className={styles.attachment}
            type="button"
            onClick={() => onAttach(null)}
            aria-label={attachment + ' 첨부 취소'}
          >
            <Paperclip size={13} />
            {attachment}
            <X size={13} />
          </button>
        )}
        <textarea
          ref={inputRef}
          aria-label={recipient + '에게 메시지 보내기'}
          rows={2}
          value={draft}
          placeholder={
            work.submitted
              ? '제출이 완료되었습니다'
              : isClaude
                ? 'Claude에게 질문하기'
                : 'Codex에 작업 요청하기'
          }
          maxLength={2000}
          disabled={work.submitted}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKey}
        />
        <div className={styles.actions}>
          <label className={styles.attach} title="제공 자료 첨부">
            <Plus size={19} />
            <select
              aria-label="제공 자료 첨부"
              value=""
              disabled={work.submitted}
              onChange={(event) => attach(event.target.value)}
            >
              <option disabled value="">
                제공 자료 선택
              </option>
              {scenario.resources.map((resource) => (
                <option key={resource.file} value={resource.file}>
                  {resource.name} · {resource.file}
                </option>
              ))}
            </select>
          </label>
          <span title="실제 AI에 연결하지 않고 준비된 기능만 실행합니다.">
            모의 실습
          </span>
          <button
            className={styles.send}
            type="submit"
            aria-label="전송"
            title="전송 (Enter)"
            disabled={!draft.trim() || work.submitted}
          >
            <ArrowUp size={17} strokeWidth={2.5} />
          </button>
        </div>
      </form>
    </div>
  );
}
