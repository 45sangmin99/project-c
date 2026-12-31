import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { HINTS } from './hints';
import { joinClasses } from './join-classes';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

interface IconButtonProps extends ButtonProps {
  /** 버튼의 이름. 오래 올려 두면 HINTS의 설명과 함께 보인다. */
  readonly name: string;
  readonly keys?: string;
  /** 지금 누를 수 없는 이유. 넣으면 설명 대신 보인다. */
  readonly reason?: string;
  readonly children: ReactNode;
}

export function IconButton({
  name,
  keys,
  reason,
  className,
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      {...props}
      aria-label={name}
      data-tip={name}
      data-tip-text={reason ?? HINTS[name]}
      data-tip-keys={keys}
      className={joinClasses(
        'grid size-7.5 shrink-0 place-items-center rounded-[8px] text-(--ade-muted) enabled:hover:bg-(--ade-hover) enabled:hover:text-(--ade-ink) aria-expanded:bg-(--ade-hover) aria-expanded:text-(--ade-ink)',
        className,
      )}
    >
      {children}
    </button>
  );
}

interface TextButtonProps extends ButtonProps {
  readonly look?: 'plain' | 'line' | 'solid' | 'danger';
  readonly isLarge?: boolean;
}
const looks = {
  plain: 'enabled:hover:bg-(--ade-hover) aria-expanded:bg-(--ade-hover)',
  line: 'border border-(--ade-line-strong) enabled:hover:bg-(--ade-hover)',
  solid:
    'bg-(--ade-solid) font-medium text-(--ade-on-solid) enabled:hover:opacity-88',
  danger:
    'border border-(--ade-line-strong) text-(--ade-del) enabled:hover:bg-(--ade-hover)',
};

export function TextButton({
  look = 'plain',
  isLarge = false,
  className,
  ...props
}: TextButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={joinClasses(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[8px] text-(length:--ade-m) whitespace-nowrap',
        isLarge ? 'h-9 px-3.5' : 'h-7.5 px-2.5',
        looks[look],
        className,
      )}
    />
  );
}
