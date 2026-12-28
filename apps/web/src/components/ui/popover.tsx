'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { joinClassNames } from '@/lib/class-names';
import styles from './popover.module.css';

interface PopoverProps {
  readonly trigger: ReactNode;
  readonly triggerClassName?: string;
  /** 버튼에 글자가 없거나 글자만으로 뜻이 부족할 때 쓴다. */
  readonly triggerLabel?: string;
  readonly align?: 'start' | 'end';
  readonly className?: string;
  readonly children: ReactNode;
}

/** 버튼을 누르면 아래에 열리는 메뉴. 고르거나 바깥을 누르거나 Esc를 누르면 닫힌다. */
export function Popover({
  trigger,
  triggerClassName,
  triggerLabel,
  align = 'start',
  className,
  children,
}: PopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOutside(event: Event): void {
      if (
        event.target instanceof Node &&
        !anchorRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  function closeOnSelect(event: MouseEvent<HTMLDivElement>): void {
    if (event.target instanceof Element && event.target.closest('a, button')) {
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }

  return (
    <div ref={anchorRef} className={styles.anchor}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen(!isOpen)}
      >
        {trigger}
      </button>
      {isOpen && (
        <div
          id={menuId}
          className={joinClassNames(styles.menu, styles[align], className)}
          onClick={closeOnSelect}
        >
          {children}
        </div>
      )}
    </div>
  );
}
