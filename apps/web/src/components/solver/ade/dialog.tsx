'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';

interface DialogProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
  /** 넣지 않으면 Esc로 닫을 수 없다. */
  readonly onClose?: () => void;
}

export function Dialog({ title, children, actions, onClose }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[18px] border border-(--ade-line-strong) bg-(--ade-bg) p-6 text-(length:--ade-l) text-(--ade-ink) shadow-(--ade-shadow) backdrop:bg-[rgb(0_0_0/0.42)]"
    >
      <h2
        id={titleId}
        className="mb-1 text-(length:--ade-title) font-bold text-(--ade-ink)"
      >
        {title}
      </h2>
      <div className="grid gap-3">{children}</div>
      {actions && (
        <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>
      )}
    </dialog>
  );
}
