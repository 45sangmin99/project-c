'use client';

import { useEffect, useRef, useState } from 'react';

const WAIT_MS = 600;
interface Tip {
  readonly owner: HTMLElement;
  readonly name: string;
  readonly text?: string;
  readonly keys?: string;
}

/** 아이콘 버튼에 잠시 머물면 이름과 설명, 단축키를 보인다. 버튼은 data-tip으로 내용을 적는다. */
export function TipLayer() {
  const layer = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let owner: HTMLElement | null = null;
    function hide() {
      clearTimeout(timer);
      owner = null;
      setTip(null);
    }
    function wait(target: EventTarget | null) {
      const next =
        target instanceof Element
          ? target.closest<HTMLElement>('[data-ade] [data-tip]')
          : null;
      if (next === owner) {
        return;
      }
      hide();
      const name = next?.dataset.tip;
      if (!next || !name) {
        return;
      }
      owner = next;
      const { tipText: text, tipKeys: keys } = next.dataset;
      timer = setTimeout(() => {
        // 메뉴를 연 버튼에는 설명을 겹쳐 보이지 않는다.
        if (next.isConnected && next.getAttribute('aria-expanded') !== 'true') {
          setTip({ owner: next, name, text, keys });
        }
      }, WAIT_MS);
    }
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        wait(event.target);
      }
    };
    const focus = (event: FocusEvent) => {
      if (
        event.target instanceof Element &&
        event.target.matches('button:focus-visible')
      ) {
        wait(event.target);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hide();
      }
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('keydown', key);
    };
  }, []);

  useEffect(() => {
    const node = layer.current;
    if (!node || !tip) {
      return;
    }
    node.showPopover();
    const at = tip.owner.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const left = at.left + at.width / 2 - box.width / 2;
    const below = at.bottom + 8;
    node.style.left =
      Math.max(8, Math.min(left, window.innerWidth - box.width - 8)) + 'px';
    node.style.top =
      (below + box.height < window.innerHeight
        ? below
        : at.top - box.height - 8) + 'px';
    return () => node.hidePopover();
  }, [tip]);

  return (
    <div
      ref={layer}
      popover="manual"
      role="tooltip"
      className="pointer-events-none fixed inset-auto m-0 max-w-65 rounded-[10px] border-0 bg-(--ade-solid) px-3 py-2 text-(length:--ade-s) leading-normal text-(--ade-on-solid)"
    >
      <span className="font-medium">{tip?.name}</span>
      {tip?.keys && <kbd className="ml-2 font-sans opacity-70">{tip.keys}</kbd>}
      {tip?.text && <p className="opacity-80">{tip.text}</p>}
    </div>
  );
}
