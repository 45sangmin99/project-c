import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { ArrowUp, Plus, Smile, Square } from "lucide-react";

type Props = {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  write: (value: string) => void;
  placeholder: string;
  label: string;
  submitLabel: string;
  submit: () => void;
  stop?: () => void;
  tools?: ReactNode;
  toolIcon?: ReactNode;
};
const reactions = ["👍", "🙌", "😂", "❤️", "🥹", "🔥", "🎮", "👀"];

export function Composer({
  field,
  value,
  write,
  placeholder,
  label,
  submitLabel,
  submit,
  stop,
  tools,
  toolIcon,
}: Props) {
  const [menu, setMenu] = useState<"tools" | "emoji" | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => {
      if (!form.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);

  function send() {
    if (stop || !value.trim()) return;
    setMenu(null);
    submit();
  }
  function addEmoji(symbol: string) {
    const el = field.current!;
    const start = el.selectionStart;
    const text = value.slice(0, start) + symbol + value.slice(el.selectionEnd);
    if (text.length > el.maxLength) return;
    write(text);
    setMenu(null);
    el.focus();
    const caret = start + symbol.length;
    requestAnimationFrame(() => el.setSelectionRange(caret, caret));
  }
  return (
    <form
      className="server-compose"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null);
      }}
      onKeyDown={(e) => {
        if (menu && e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          setMenu(null);
          field.current?.focus();
        }
      }}
    >
      {tools && (
        <>
          <button
            type="button"
            className="composer-plus"
            title="AI 도구"
            aria-label="AI 도구"
            aria-expanded={menu === "tools"}
            onClick={() => setMenu(menu === "tools" ? null : "tools")}
          >
            {toolIcon ?? <Plus />}
          </button>
          {menu === "tools" && (
            <div
              className="server-popover composer-tools"
              onClick={() => setMenu(null)}
            >
              {tools}
            </div>
          )}
        </>
      )}
      <textarea
        ref={field}
        rows={1}
        maxLength={2000}
        value={value}
        aria-label={label}
        readOnly={!!stop}
        placeholder={placeholder}
        onFocus={() => setMenu(null)}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            e.keyCode !== 229
          ) {
            e.preventDefault();
            send();
          }
        }}
      />
      <button
        type="button"
        aria-label="이모지"
        title="이모지"
        aria-expanded={menu === "emoji"}
        disabled={!!stop}
        onClick={() => setMenu(menu === "emoji" ? null : "emoji")}
      >
        <Smile />
      </button>
      {menu === "emoji" && (
        <div className="server-popover composer-emoji">
          {reactions.map((symbol) => (
            <button key={symbol} type="button" onClick={() => addEmoji(symbol)}>
              {symbol}
            </button>
          ))}
        </div>
      )}
      {stop ? (
        <button
          type="button"
          key="stop"
          className="composer-send"
          onClick={stop}
          aria-label="응답 중지"
        >
          <Square fill="currentColor" />
        </button>
      ) : (
        <button
          type="submit"
          key="send"
          className="composer-send"
          aria-label={submitLabel}
          disabled={!value.trim()}
        >
          <ArrowUp />
        </button>
      )}
    </form>
  );
}
