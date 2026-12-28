'use client';

import { IconX } from '@tabler/icons-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconButton } from './button';
import styles from './dialog.module.css';
import { Icon } from './icon';

interface DialogProps {
  readonly title: string;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly canClose?: boolean;
  readonly children: ReactNode;
}

export function Dialog({
  title,
  isOpen,
  onClose,
  canClose = true,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (isOpen) {
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (!canClose) event.preventDefault();
      }}
    >
      {isOpen && (
        <>
          <div className={styles.header}>
            <h2 id={titleId} className="title-dialog">
              {title}
            </h2>
            <IconButton label="닫기" onClick={onClose} disabled={!canClose}>
              <Icon icon={IconX} size={22} />
            </IconButton>
          </div>
          {children}
        </>
      )}
    </dialog>
  );
}
