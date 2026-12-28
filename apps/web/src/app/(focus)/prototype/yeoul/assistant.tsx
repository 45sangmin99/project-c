import {
  ArrowUp,
  Check,
  FileText,
  Paperclip,
  X,
  FilePenLine,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  type RefObject,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FIRST_PROMPT,
  STARTER,
  FILES,
  MATERIALS,
  type Turn,
  type FileId,
} from './task';
import { AttachmentName, ChatTitle } from './window-ui';
import { Artwork } from './chrome';
import { IncomingText } from './incoming-text';

interface AssistantProps {
  readonly composerRef: RefObject<HTMLDivElement | null>;
  readonly prompt: string;
  readonly files: readonly FileId[];
  readonly turns: readonly Turn[];
  readonly picking: boolean;
  readonly drafting: boolean;
  readonly echo: boolean;
  readonly onClearEcho: () => void;
  readonly dropping: boolean;
  readonly onPrompt: (value: string) => void;
  readonly onPick: (value: boolean) => void;
  readonly onToggle: (id: FileId) => void;
  readonly onSend: () => void;
  readonly onUse: (text: string) => void;
  readonly onDrop: () => void;
}

export function Assistant({
  composerRef,
  prompt,
  files,
  turns,
  picking,
  drafting,
  echo,
  onClearEcho,
  dropping,
  onPrompt,
  onPick,
  onToggle,
  onSend,
  onUse,
  onDrop,
}: AssistantProps) {
  const logRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const [previousReplies] = useState(
    () => turns.filter((turn) => turn.mode !== 'pending').length,
  );
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!picking) return;
    function dismiss(event: Event) {
      if (
        event.target instanceof Node &&
        !composerRef.current?.contains(event.target)
      )
        onPick(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onPick(false);
        fieldRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', onKey);
    };
  }, [picking, onPick, composerRef]);
  // 키보드나 창 전환으로 높이가 줄어도 최신 답변을 놓치지 않는다.
  // 이전 대화를 읽는 중에는 사용자가 옮긴 위치를 그대로 둔다.
  useLayoutEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const observer = new ResizeObserver(() => {
      if (pinnedRef.current) log.scrollTop = log.scrollHeight;
    });
    observer.observe(log);
    return () => observer.disconnect();
  }, []);
  const suggestion = turns.length
    ? ''
    : files.length
      ? '첨부한 자료로 고객용 점검 공지를 120자 이내로 써 줘.'
      : STARTER;
  const showSuggestion = !!suggestion && !prompt;
  const showEcho = showSuggestion && echo;
  function acceptSuggestion() {
    onClearEcho();
    onPrompt(suggestion);
    fieldRef.current?.focus();
  }
  const fileCount = new Set([...files, ...turns.flatMap((turn) => turn.files)])
    .size;
  const awaiting = turns.at(-1)?.mode === 'pending';
  useLayoutEffect(() => {
    const log = logRef.current;
    const reply = log?.lastElementChild?.lastElementChild;
    if (!awaiting && !pinnedRef.current) return;
    if (turns.length && log && reply instanceof HTMLElement) {
      const top =
        reply.getBoundingClientRect().top -
        log.getBoundingClientRect().top +
        log.scrollTop;
      log.scrollTop = Math.min(log.scrollHeight, top - 16);
      pinnedRef.current =
        log.scrollHeight - log.scrollTop <= log.clientHeight + 2;
    }
  }, [turns, awaiting]);
  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        if (dropping) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(event) => {
        if (dropping) {
          event.preventDefault();
          onDrop();
        }
      }}
    >
      <ChatTitle count={fileCount} />
      <div
        ref={logRef}
        onScroll={({ currentTarget: log }) => {
          pinnedRef.current =
            log.scrollHeight - log.scrollTop <= log.clientHeight + 2;
        }}
        role="log"
        aria-label="Orca 대화"
        className="min-h-0 flex-1 space-y-8 overflow-y-auto p-5 md:p-6"
      >
        {!turns.length && (
          <div className="yl-empty grid h-full place-content-center justify-items-center gap-3 text-center">
            <span className="yl-art mb-1 size-14">
              <Artwork app="orca" />
            </span>

            <p className="text-body">
              {files.length ? (
                '첨부한 자료를 바탕으로 첫 질문을 보내세요.'
              ) : (
                <>
                  프로젝트 자료를 참고해 고객용 공지문을
                  <br />
                  공백 포함 120자 이내로 완성하세요.
                </>
              )}
            </p>
          </div>
        )}
        {turns.map((turn, i) => (
          <div className="space-y-6" key={i}>
            <div className="ml-auto flex max-w-full flex-col items-end gap-2">
              {turn.files.map((id) => (
                <AttachmentName key={id} id={id} />
              ))}
              <p className="yl-question whitespace-pre-wrap px-4 py-3">
                {turn.question}
              </p>
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="yl-art size-6">
                  <Artwork app="orca" />
                </span>
                <strong>Orca</strong>
                <span className="text-caption text-muted">
                  {turn.mode === 'demo'
                    ? '모의 응답'
                    : turn.mode === 'model'
                      ? 'RAON'
                      : ''}
                </span>
              </div>
              {turn.mode === 'pending' ? (
                <p className="yl-thinking text-reading flex items-center gap-1 text-blue-hover">
                  <span className="visually-hidden">답변 작성 중</span>
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-round bg-current"
                  />
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-round bg-current"
                  />
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-round bg-current"
                  />
                </p>
              ) : (
                <IncomingText
                  className="text-reading whitespace-pre-wrap"
                  text={turn.answer}
                  instant={i < previousReplies || i < turns.length - 1}
                >
                  <button
                    className="yl-action label-button flex items-center gap-2 px-3 py-2"
                    onClick={() => onUse(turn.answer)}
                  >
                    <FilePenLine size={16} />
                    공지문에 적용
                  </button>
                </IncomingText>
              )}
            </div>
          </div>
        ))}
      </div>
      <div
        ref={composerRef}
        role="group"
        aria-label="질문 입력과 자료 첨부"
        tabIndex={-1}
        className="yl-composer relative m-4 mt-0 p-3 md:m-5 md:mt-0"
        onPointerEnter={showEcho ? onClearEcho : undefined}
        onPointerDown={showEcho ? onClearEcho : undefined}
      >
        {files.length > 0 && (
          <div className="yl-attachments mb-2 flex max-h-16 flex-wrap gap-1 overflow-y-auto">
            {files.map((id) => (
              <button
                key={id}
                className="text-caption flex items-center gap-1 rounded-panel bg-track px-2 py-1"
                aria-label={FILES[id].name + ' 첨부 취소'}
                onClick={() => onToggle(id)}
              >
                <FileText size={16} />
                {FILES[id].name}
                <X size={16} />
              </button>
            ))}
          </div>
        )}
        <div className="relative">
          <AnimatePresence initial={false}>
            {showEcho && (
              <motion.div
                key="echo"
                initial={{ clipPath: 'inset(0 0% 0 0)', opacity: 1 }}
                className="yl-input pointer-events-none absolute inset-0 z-10 p-1"
                aria-hidden="true"
                exit={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {FIRST_PROMPT}
              </motion.div>
            )}
          </AnimatePresence>
          <textarea
            className="yl-input block w-full resize-none p-1"
            rows={2}
            data-target="prompt"
            ref={fieldRef}
            placeholder={showEcho ? '' : suggestion || 'Orca에게 질문하기'}
            aria-description={
              showSuggestion
                ? 'Tab 키로 추천 문장을 입력할 수 있습니다.'
                : undefined
            }
            aria-label="Orca에게 질문하기"
            value={prompt}
            maxLength={2000}
            onFocus={() => {
              onPick(false);
              onClearEcho();
            }}
            onChange={(event) => onPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (
                showSuggestion &&
                event.key === 'Tab' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                acceptSuggestion();
                return;
              }
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                if (!awaiting && prompt.trim()) onSend();
              }
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            className="yl-subtle label-button flex items-center gap-1 p-2"
            aria-expanded={picking}
            onClick={() => onPick(!picking)}
          >
            <Paperclip size={18} />
            자료 첨부
          </button>
          <span className="ml-auto" />
          {showSuggestion && !showEcho && (
            <button
              type="button"
              className="yl-suggest text-caption yl-subtle flex items-center gap-1.5 px-2 py-1.5 text-muted"
              onClick={acceptSuggestion}
            >
              추천 문장 사용
              <kbd className="rounded-control bg-track px-1.5 font-sans">
                Tab
              </kbd>
            </button>
          )}
          <button
            className="yl-send grid size-9 place-items-center rounded-round bg-ink text-on-fill"
            disabled={!prompt.trim() || awaiting}
            onClick={() => {
              onSend();
              fieldRef.current?.focus();
            }}
            aria-label="전송"
          >
            <ArrowUp size={20} />
          </button>
        </div>
        {picking && (
          <div className="yl-picker absolute left-0 z-10 flex flex-col bg-surface p-2 shadow-menu">
            {[...MATERIALS, ...(drafting ? ['draft' as const] : [])].map(
              (id) => (
                <button
                  key={id}
                  aria-pressed={files.includes(id)}
                  className="yl-subtle text-cell flex min-h-control items-center gap-2 px-3 py-2"
                  onClick={() => {
                    onToggle(id);
                    onPick(false);
                    fieldRef.current?.focus();
                  }}
                >
                  <FileText size={16} />
                  {FILES[id].name}
                  {files.includes(id) && <Check size={16} />}
                </button>
              ),
            )}
          </div>
        )}
      </div>
      {dropping && (
        <div className="yl-drop pointer-events-none absolute inset-2 grid place-items-center bg-blue-bg/90 text-blue-hover">
          여기에 놓아 첨부
        </div>
      )}
    </div>
  );
}
