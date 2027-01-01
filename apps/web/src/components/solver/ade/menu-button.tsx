'use client';

import {
  type ReactNode,
  type ToggleEvent,
  useId,
  useRef,
  useState,
} from 'react';
import { HINTS } from './hints';

export type MenuEntry =
  | { readonly title: string }
  | {
      readonly label: string;
      readonly note?: string;
      readonly icon?: ReactNode;
      readonly end?: string;
      readonly isOn?: boolean;
      /** 지금 고를 수 없는 이유 */
      readonly blockedBy?: string;
      readonly onSelect: () => void;
    };

interface MenuButtonProps {
  readonly name: string;
  readonly keys?: string;
  readonly entries: readonly MenuEntry[];
  readonly className?: string;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

/** 누르면 메뉴가 열리고 다시 누르면 닫힌다. 여닫기는 브라우저의 popover에 맡긴다. */
export function MenuButton({
  name,
  keys,
  entries,
  className,
  disabled,
  children,
}: MenuButtonProps) {
  const id = useId();
  const owner = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  function place(event: ToggleEvent<HTMLDivElement>) {
    const isOpening = event.newState === 'open';
    setIsOpen(isOpening);
    const node = event.currentTarget;
    const at = owner.current?.getBoundingClientRect();
    if (!isOpening || !at) {
      node.style.visibility = 'hidden';
      return;
    }
    const box = node.getBoundingClientRect();
    const below = at.bottom + 6;
    node.style.left =
      Math.max(8, Math.min(at.left, window.innerWidth - box.width - 8)) + 'px';
    node.style.top =
      Math.max(
        8,
        below + box.height < window.innerHeight
          ? below
          : at.top - box.height - 6,
      ) + 'px';
    node.style.visibility = 'visible';
    node.querySelector<HTMLElement>('button:enabled')?.focus();
  }

  function move(step: number) {
    const items = [
      ...(menu.current?.querySelectorAll<HTMLElement>('button:enabled') ?? []),
    ];
    const at = items.findIndex((item) => item === document.activeElement);
    items.at((at + step + items.length) % items.length)?.focus();
  }

  return (
    <>
      <button
        ref={owner}
        type="button"
        popoverTarget={id}
        disabled={disabled}
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        data-tip={name}
        data-tip-text={HINTS[name]}
        data-tip-keys={keys}
        className={className}
      >
        {children}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={name}
        // 자리를 정하기 전에 엉뚱한 곳에 잠깐 보이지 않게 한다.
        style={{ visibility: 'hidden' }}
        onToggle={place}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            move(event.key === 'ArrowDown' ? 1 : -1);
          }
        }}
        className="fixed inset-auto m-0 max-h-[70vh] min-w-52 max-w-80 overflow-auto rounded-[12px] border border-(--ade-line-strong) bg-(--ade-bg) p-1.25 text-(--ade-ink) shadow-(--ade-shadow)"
      >
        {entries.map((entry, index) =>
          'title' in entry ? (
            <p
              key={index}
              className="px-2.25 pt-1.5 pb-0.75 text-(length:--ade-s) text-(--ade-muted)"
            >
              {entry.title}
            </p>
          ) : (
            <button
              key={index}
              type="button"
              role={entry.isOn === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={entry.isOn}
              disabled={entry.blockedBy !== undefined}
              onClick={() => {
                menu.current?.hidePopover();
                entry.onSelect();
              }}
              className="flex w-full items-center gap-2.25 rounded-[8px] px-2.25 py-1.5 text-left text-(length:--ade-m) enabled:hover:bg-(--ade-hover) focus-visible:bg-(--ade-hover) focus-visible:outline-none"
            >
              {entry.icon}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{entry.label}</span>
                {(entry.blockedBy ?? entry.note) && (
                  <small className="block text-(length:--ade-s) leading-[1.45] text-(--ade-muted)">
                    {entry.blockedBy ?? entry.note}
                  </small>
                )}
              </span>
              {(entry.end || entry.isOn) && (
                <span className="shrink-0 pl-3 text-(length:--ade-s) text-(--ade-muted)">
                  {entry.isOn ? '✓' : entry.end}
                </span>
              )}
            </button>
          ),
        )}
      </div>
    </>
  );
}
