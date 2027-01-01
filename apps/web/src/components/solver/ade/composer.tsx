import {
  IconArrowUp,
  IconPaperclip,
  IconPhoto,
  IconPin,
  IconPlayerStopFilled,
  IconX,
} from '@tabler/icons-react';
import { MAX_CHAT_IMAGES } from '@project-c/contracts';
import { type ReactNode, useId, useRef, useState } from 'react';
import { emptyDraft, useSession, useTreeFiles, useWork } from './ade-context';
import { IconButton } from './buttons';
import { FileIcon } from './file-icon';
import { QueueList } from './queue-list';
import { ApprovalMenu, ModelMenu } from './session-options';
import { shrinkImage } from './shrink-image';
import { composeMessage } from './turns';

const MAX_LENGTH = 16_000;
const MAX_CHOICES = 50;
const round = 'size-8! rounded-full! bg-(--ade-solid)! text-(--ade-on-solid)!';
const IMAGE_ONLY = '붙인 이미지를 봐 주세요.';

/** 커서 바로 앞에 쓰고 있는 @낱말 */
function findMention(text: string, caret: number): string | null {
  return /(?:^|\s)@(\S*)$/.exec(text.slice(0, caret))?.[1] ?? null;
}

export function Composer({
  session: id,
  onSend,
}: {
  readonly session: string;
  readonly onSend: () => void;
}) {
  const { drafts, changeDraft, send, isBlocked, can } = useWork();
  const { list } = useTreeFiles();
  const session = useSession(id)?.session;
  const draft = drafts[id] ?? emptyDraft;
  const active = session?.active ?? null;
  const canQueue = can('queue');
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const listId = useId();
  // @로 찾는 낱말. 붙이기 버튼으로 열면 빈 낱말이고, 고르는 중이 아니면 null이다.
  const [mention, setMention] = useState<string | null>(null);
  const [chosen, setChosen] = useState(0);
  const [imageError, setImageError] = useState('');
  const choices =
    mention === null
      ? []
      : list
          .filter(
            ({ path }) =>
              path.toLowerCase().includes(mention.toLowerCase()) &&
              !draft.files.includes(path),
          )
          .slice(0, MAX_CHOICES);
  const quotes = draft.quotes.map((quote) => quote.text).join('\n\n');
  const body = [quotes, draft.text.trim()].filter(Boolean).join('\n\n');
  const message = composeMessage(
    draft.files,
    body || (draft.images.length ? IMAGE_ONLY : ''),
  );
  const isEmpty = !body && !draft.images.length;
  const isTooLong = message.length > MAX_LENGTH;
  const canSend = !isEmpty && !isTooLong && !isBlocked && (!active || canQueue);

  function submit(when: 'queue' | 'steer' = 'queue') {
    if (!canSend) {
      return;
    }
    const isSent = send({
      type: 'chat.send',
      requestId: crypto.randomUUID(),
      data: {
        text: message,
        ...(id === 'main' ? {} : { session: id }),
        ...(canQueue ? { when } : {}),
        ...(draft.images.length
          ? {
              images: draft.images.map(({ mimeType, data }) => ({
                mimeType,
                data,
              })),
            }
          : {}),
      },
    });
    if (isSent) {
      changeDraft(id, () => emptyDraft);
      setMention(null);
      onSend();
    }
  }
  async function addImages(files: readonly File[]) {
    setImageError('');
    const room = MAX_CHAT_IMAGES - draft.images.length;
    if (files.length > room) {
      setImageError(
        `이미지는 한 번에 ${MAX_CHAT_IMAGES}장까지 붙일 수 있습니다.`,
      );
    }
    for (const file of files.slice(0, room)) {
      try {
        const image = await shrinkImage(file);
        changeDraft(id, (current) => ({
          ...current,
          images: [...current.images, image].slice(0, MAX_CHAT_IMAGES),
        }));
      } catch (error) {
        setImageError(
          error instanceof Error
            ? error.message
            : '이미지를 붙이지 못했습니다.',
        );
      }
    }
  }
  const picturesIn = (transfer: DataTransfer) =>
    can('images')
      ? [...transfer.files].filter((file) => file.type.startsWith('image/'))
      : [];
  function attach(path: string) {
    const node = input.current;
    changeDraft(id, (current) => {
      const caret = node?.selectionStart ?? current.text.length;
      const word = findMention(current.text, caret);
      const text =
        word === null
          ? current.text
          : current.text.slice(0, caret - word.length - 1) +
            current.text.slice(caret);
      return { ...current, text, files: [...current.files, path] };
    });
    setMention(null);
    node?.focus();
  }

  return (
    <div className="mx-auto w-full max-w-180 shrink-0 px-4 pb-4">
      <QueueList
        session={id}
        items={session?.queue ?? []}
        onEdit={() => input.current?.focus()}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        onDrop={(event) => {
          const pictures = picturesIn(event.dataTransfer);
          if (pictures.length) {
            event.preventDefault();
            addImages(pictures).catch(reportError);
          }
        }}
        className="relative rounded-[16px] border border-(--ade-line-strong) bg-(--ade-bg) focus-within:border-(--ade-muted)"
      >
        {mention !== null && (
          <div
            id={listId}
            role="listbox"
            aria-label="붙일 파일"
            className="absolute inset-x-0 bottom-full z-5 mb-1.5 max-h-64 overflow-auto rounded-[12px] border border-(--ade-line-strong) bg-(--ade-bg) p-1.25 shadow-(--ade-shadow)"
          >
            {choices.map(({ path }, index) => (
              <div
                key={path}
                id={`${listId}-${index}`}
                ref={(node) => {
                  if (index === chosen) {
                    node?.scrollIntoView({ block: 'nearest' });
                  }
                }}
                role="option"
                aria-selected={index === chosen}
                // 입력창의 초점을 잃지 않고 고른다.
                onPointerDown={(event) => {
                  event.preventDefault();
                  attach(path);
                }}
                className="flex cursor-pointer items-center gap-2 rounded-[8px] px-2.25 py-1.5 text-(length:--ade-m) hover:bg-(--ade-hover) aria-selected:bg-(--ade-hover)"
              >
                <FileIcon path={path} />
                <span className="truncate">{path}</span>
              </div>
            ))}
            {!choices.length && (
              <p className="px-2.25 py-1.5 text-(length:--ade-m) text-(--ade-muted)">
                붙일 파일이 없습니다
              </p>
            )}
          </div>
        )}
        {(draft.files.length > 0 ||
          draft.quotes.length > 0 ||
          draft.images.length > 0) && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3">
            {draft.images.map((image) => (
              <span key={image.id} className="relative">
                <img
                  src={`data:${image.mimeType};base64,${image.data}`}
                  alt={image.name}
                  className="h-14 max-w-28 rounded-[10px] border border-(--ade-line-strong) object-cover"
                />
                <button
                  type="button"
                  aria-label={image.name + ' 빼기'}
                  onClick={() =>
                    changeDraft(id, (current) => ({
                      ...current,
                      images: current.images.filter((item) => item !== image),
                    }))
                  }
                  className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-(--ade-solid) text-(--ade-on-solid)"
                >
                  <IconX size={12} aria-hidden />
                </button>
              </span>
            ))}
            {draft.files.map((path) => (
              <Chip
                key={path}
                icon={<FileIcon path={path} />}
                label={path}
                onRemove={() =>
                  changeDraft(id, (current) => ({
                    ...current,
                    files: current.files.filter((file) => file !== path),
                  }))
                }
              />
            ))}
            {draft.quotes.map((quote, index) => (
              <Chip
                key={index}
                icon={<IconPin size={14} aria-hidden />}
                label={quote.label}
                onRemove={() =>
                  changeDraft(id, (current) => ({
                    ...current,
                    quotes: current.quotes.filter((item) => item !== quote),
                  }))
                }
              />
            ))}
          </div>
        )}
        <textarea
          ref={input}
          data-composer={id}
          aria-label="AI에게 요청"
          aria-expanded={mention !== null}
          aria-controls={listId}
          aria-activedescendant={
            choices.length ? `${listId}-${chosen}` : undefined
          }
          role="combobox"
          aria-autocomplete="list"
          rows={2}
          maxLength={MAX_LENGTH}
          placeholder={
            active
              ? canQueue
                ? '다음에 할 일 보내기. ⌘Enter로 보내면 바로 전합니다'
                : '답이 끝나면 다음 요청을 보낼 수 있습니다'
              : 'AI에게 요청하기. @를 쓰면 파일을 붙입니다'
          }
          value={draft.text}
          onChange={(event) => {
            const { value, selectionStart } = event.target;
            changeDraft(id, (current) => ({ ...current, text: value }));
            setMention(findMention(value, selectionStart));
            setChosen(0);
          }}
          onBlur={() => setMention(null)}
          onPaste={(event) => {
            const pictures = picturesIn(event.clipboardData);
            if (pictures.length) {
              event.preventDefault();
              addImages(pictures).catch(reportError);
            }
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (mention !== null) {
              if (event.key === 'Escape') {
                event.preventDefault();
                setMention(null);
                return;
              }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setChosen(
                  (chosen + step + choices.length) %
                    Math.max(1, choices.length),
                );
                return;
              }
              const choice = choices.at(chosen);
              if ((event.key === 'Enter' || event.key === 'Tab') && choice) {
                event.preventDefault();
                attach(choice.path);
                return;
              }
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit(event.metaKey || event.ctrlKey ? 'steer' : 'queue');
            }
          }}
          className="block field-sizing-content [font-family:inherit] max-h-60 min-h-15 w-full resize-none border-0 bg-transparent px-4 pt-3 pb-1 text-(length:--ade-l) leading-[1.6] placeholder:text-(--ade-muted) focus-visible:outline-none"
        />
        {isTooLong && (
          <p
            role="alert"
            className="px-4 text-(length:--ade-s) text-(--ade-del)"
          >
            붙인 내용을 포함해 {MAX_LENGTH.toLocaleString('ko-KR')}자까지 보낼
            수 있습니다.
          </p>
        )}
        {imageError && (
          <p
            role="alert"
            className="px-4 text-(length:--ade-s) text-(--ade-del)"
          >
            {imageError}
          </p>
        )}
        <footer className="flex items-center gap-1 px-2 pb-2">
          <IconButton
            name="파일 붙이기"
            aria-expanded={mention !== null}
            // 누르는 동안 입력창이 초점을 잃어 목록이 닫히지 않게 한다.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              setMention(mention === null ? '' : null);
              setChosen(0);
              input.current?.focus();
            }}
          >
            <IconPaperclip size={16} />
          </IconButton>
          {can('images') && (
            <>
              <IconButton
                name="이미지 붙이기"
                onClick={() => picker.current?.click()}
              >
                <IconPhoto size={16} />
              </IconButton>
              <input
                ref={picker}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  addImages([...(event.target.files ?? [])]).catch(reportError);
                  event.target.value = '';
                  input.current?.focus();
                }}
              />
            </>
          )}
          {session && <ModelMenu session={session} />}
          {session && <ApprovalMenu session={session} />}
          <span className="flex-1" />
          {active && (
            <IconButton
              name="멈추기"
              disabled={isBlocked}
              onClick={() => {
                send({
                  type: 'chat.cancel',
                  requestId: active,
                  ...(id === 'main' ? {} : { data: { session: id } }),
                });
                input.current?.focus();
              }}
              className={isEmpty || !canQueue ? round : undefined}
            >
              <IconPlayerStopFilled size={14} />
            </IconButton>
          )}
          {(!active || (canQueue && !isEmpty)) && (
            <IconButton
              name={active ? '다음 차례로 보내기' : '보내기'}
              type="submit"
              disabled={!canSend}
              className={round}
            >
              <IconArrowUp size={17} />
            </IconButton>
          )}
        </footer>
      </form>
    </div>
  );
}

function Chip({
  icon,
  label,
  onRemove,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly onRemove: () => void;
}) {
  return (
    <span className="flex h-6.5 max-w-full items-center gap-1.5 rounded-[8px] border border-(--ade-line-strong) pr-0.5 pl-2 text-(length:--ade-s)">
      {icon}
      <span className="truncate">{label}</span>
      <button
        type="button"
        aria-label={label + ' 빼기'}
        onClick={onRemove}
        className="grid size-5 shrink-0 place-items-center rounded-[6px] text-(--ade-muted) hover:bg-(--ade-hover) hover:text-(--ade-ink)"
      >
        <IconX size={12} aria-hidden />
      </button>
    </span>
  );
}
