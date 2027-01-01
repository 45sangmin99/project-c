import { IconArrowUp, IconClock, IconPencil, IconX } from '@tabler/icons-react';
import { useWork } from './ade-context';
import { IconButton } from './buttons';
import type { QueuedRequest } from './sessions-state';
import { parseMessage } from './turns';

interface QueueListProps {
  readonly session: string;
  readonly items: readonly QueuedRequest[];
  readonly onEdit: () => void;
}

/** AI가 하던 일을 마치기를 기다리는 요청 */
export function QueueList({ session, items, onEdit }: QueueListProps) {
  const { send, changeDraft, isBlocked } = useWork();
  if (!items.length) {
    return null;
  }
  const change = (requestId: string, action: 'now' | 'remove') =>
    send({ type: 'chat.queue', data: { session, requestId, action } });
  return (
    <ul
      aria-label="기다리는 요청"
      className="mx-3 rounded-t-[12px] border border-b-0 border-(--ade-line) bg-(--ade-side) py-1 pr-1 pl-3"
    >
      {items.map((item) => {
        const { files, text } = parseMessage(item.text);
        const attached = files.length + item.images;
        return (
          <li
            key={item.requestId}
            className="flex min-h-7.5 items-center gap-1 text-(length:--ade-m)"
          >
            <IconClock
              size={14}
              aria-hidden
              className="mr-1 text-(--ade-muted)"
            />
            <span className="min-w-0 flex-1 truncate">
              {text || files.join(', ')}
            </span>
            {attached > 0 && (
              <span className="shrink-0 text-(length:--ade-s) text-(--ade-muted)">
                첨부 {attached}개
              </span>
            )}
            <IconButton
              name="지금 보내기"
              disabled={isBlocked}
              onClick={() => change(item.requestId, 'now')}
            >
              <IconArrowUp size={15} />
            </IconButton>
            {/* 그림은 서버에만 있어 입력창으로 되돌릴 수 없다. */}
            {item.images === 0 && (
              <IconButton
                name="고쳐 쓰기"
                disabled={isBlocked}
                onClick={() => {
                  if (change(item.requestId, 'remove')) {
                    changeDraft(session, (draft) => ({
                      ...draft,
                      text: [text, draft.text].filter(Boolean).join('\n'),
                      files: [...new Set([...draft.files, ...files])],
                    }));
                    onEdit();
                  }
                }}
              >
                <IconPencil size={15} />
              </IconButton>
            )}
            <IconButton
              name="빼기"
              disabled={isBlocked}
              onClick={() => change(item.requestId, 'remove')}
            >
              <IconX size={15} />
            </IconButton>
          </li>
        );
      })}
    </ul>
  );
}
