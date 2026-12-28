'use client';

import { IconSearch } from '@tabler/icons-react';
import { useEffect, useRef, type ComponentProps } from 'react';
import styles from './fields.module.css';
import { Icon } from './icon';

interface SearchBoxProps extends Omit<
  ComponentProps<'input'>,
  'type' | 'ref' | 'placeholder' | 'aria-label' | 'className'
> {
  /** 찾을 수 있는 대상. 예: 문제 번호 또는 제목 검색 */
  readonly label: string;
}

export function SearchBox({ label, ...props }: SearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function focusOnSlash(event: KeyboardEvent): void {
      const isTyping =
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable]');
      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }

    document.addEventListener('keydown', focusOnSlash);
    return () => document.removeEventListener('keydown', focusOnSlash);
  }, []);

  return (
    <div className={styles.search}>
      <Icon icon={IconSearch} />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        {...props}
      />
      <kbd aria-hidden="true">/</kbd>
    </div>
  );
}
