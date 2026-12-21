import { useId, useLayoutEffect, useRef, useState } from "react";
import { Bot, AudioLines } from "lucide-react";

export function Odin({
  compact = false,
  tile = false,
}: {
  compact?: boolean;
  tile?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, show] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const bubble = tip.current!;
    bubble.showPopover();
    function position() {
      const rect = button.getBoundingClientRect();
      const { width, height } = bubble.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      const right = rect.right + width + 20 <= innerWidth;
      const above = rect.top > height + 20;
      const top = right
        ? Math.min(innerHeight - height - 10, Math.max(10, mid - height / 2))
        : above
          ? rect.top - height - 10
          : rect.bottom + 10;
      const left = right
        ? rect.right + 10
        : Math.min(
            innerWidth - width - 10,
            Math.max(10, rect.left + rect.width / 2 - width / 2),
          );
      bubble.dataset.side = right ? "right" : above ? "above" : "below";
      bubble.style.top = top + "px";
      bubble.style.left = left + "px";
      bubble.style.setProperty(
        "--tail",
        (right ? mid - top : rect.left + rect.width / 2 - left) + "px",
      );
    }
    function close() {
      show(false);
    }
    function outside(e: PointerEvent) {
      if (!button.contains(e.target as Node)) close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }
    position();
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", position);
    return () => {
      if (bubble.matches(":popover-open")) bubble.hidePopover();
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", position);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        className={
          tile
            ? "odin stream-person stream-odin"
            : compact
              ? "odin odin-chip"
              : "odin"
        }
        aria-label="Odin · 현재 대화 주제"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onMouseEnter={() => show(true)}
        onMouseLeave={() => show(false)}
        onClick={() => show(true)}
        onFocus={() => show(true)}
        onBlur={() => show(false)}
      >
        <span className="odin-avatar">
          <Bot size={tile ? 22 : compact ? 15 : 16} />
        </span>
        {tile ? <span className="stream-name">Odin</span> : "Odin"}
        {!compact && !tile && <span className="odin-label">AI</span>}
        {!compact && !tile && <AudioLines size={14} />}
      </button>
      <div
        id={id}
        ref={tip}
        className="odin-bubble"
        popover="manual"
        role="tooltip"
      >
        <strong>
          <AudioLines size={15} /> 현재 대화 주제
        </strong>
        <p>
          제주공항에서 다섯 명이 모일 시간과 렌터카를 언제 받을지 이야기하고
          있어요.
        </p>
      </div>
    </>
  );
}
