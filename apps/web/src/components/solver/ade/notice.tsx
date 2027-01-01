import { IconX } from '@tabler/icons-react';
import { IconButton } from './buttons';

interface NoticeProps {
  readonly text?: string | null;
  readonly canClose: boolean;
  readonly onClose: () => void;
}

export function Notice({ text, canClose, onClose }: NoticeProps) {
  if (!text) {
    return null;
  }
  return (
    <aside
      role="alert"
      className="fixed inset-x-3 top-27 z-20 mx-auto flex w-fit max-w-xl items-center gap-2 rounded-[12px] border border-(--ade-line-strong) bg-(--ade-bg) py-1.5 pr-1.5 pl-4 text-(length:--ade-m) shadow-(--ade-shadow)"
    >
      <span className="py-1">{text}</span>
      {text.includes('전체화면') && (
        <button
          type="button"
          className="shrink-0 px-1 text-(--ade-blue)"
          onClick={() => {
            document.documentElement
              .requestFullscreen()
              .then(onClose)
              .catch(() => undefined);
          }}
        >
          전체화면으로
        </button>
      )}
      {canClose && (
        <IconButton name="알림 닫기" onClick={onClose}>
          <IconX size={16} />
        </IconButton>
      )}
    </aside>
  );
}
