import {
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import * as Y from "yjs";
import {
  anchorAt,
  editText,
  resolveAnchor,
  type TripKey,
} from "../../../packages/core/board";

// Keep native selection and IME input while remote operations arrive.
function moved(position: number, delta: Y.YTextEvent["delta"]) {
  let at = 0;
  let result = position;
  for (const step of delta) {
    if (step.retain) at += step.retain;
    if (step.delete) {
      result -= Math.max(0, Math.min(step.delete, position - at));
      at += step.delete;
    }
    if (typeof step.insert === "string" && at <= position)
      result += step.insert.length;
  }
  return result;
}

// Mirror the native textarea's wrapping and draw a peer's caret over it.
export function TextCursor({
  text,
  caret,
  author,
  color,
}: {
  text: Y.Text;
  caret: string;
  author: string;
  color: string;
}) {
  const value = useSyncExternalStore(
    (refresh) => {
      text.observe(refresh);
      return () => text.unobserve(refresh);
    },
    () => text.toString(),
  );
  const index = resolveAnchor(text, caret);
  if (index === undefined) return null;
  return (
    <div
      className="trip-mirror"
      aria-hidden="true"
      style={{ "--pointer-color": color } as CSSProperties}
    >
      {value.slice(0, index)}
      <span className="trip-caret">
        <b key={caret}>{author}</b>
      </span>
      {value.slice(index)}
    </div>
  );
}

export function TripField({
  doc,
  name,
  label,
  point,
}: {
  doc: Y.Doc;
  name: TripKey;
  label: string;
  point: (caret: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const undo = useRef<Y.UndoManager | null>(null);
  const composing = useRef<Y.Doc | null>(null);
  const text = doc.getText(name);

  useLayoutEffect(() => {
    const el = input.current!;
    const manager = new Y.UndoManager(text, { trackedOrigins: new Set([el]) });
    undo.current = manager;
    const resize = () => {
      if (!el.clientWidth) return;
      el.style.height = "0";
      el.style.height = el.scrollHeight + "px";
    };
    function reflect(event: Y.YTextEvent) {
      if (composing.current) return;
      const value = text.toString();
      if (el.value !== value) {
        const start = moved(el.selectionStart, event.delta);
        const end = moved(el.selectionEnd, event.delta);
        el.value = value;
        el.setSelectionRange(start, end);
      }
      resize();
    }
    el.value = text.toString();
    resize();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      resize();
    });
    observer.observe(el);
    text.observe(reflect);
    return () => {
      text.unobserve(reflect);
      observer.disconnect();
      manager.destroy();
      composing.current?.destroy();
      composing.current = null;
    };
  }, [text]);

  function mark(el: HTMLTextAreaElement) {
    if (composing.current) return;
    const at =
      el.selectionDirection === "backward"
        ? el.selectionStart
        : el.selectionEnd;
    point(anchorAt(text, at));
  }

  function finishComposition(el: HTMLTextAreaElement) {
    const copy = composing.current;
    if (!copy) return;
    // Merge a completed Korean syllable against its original context. Peers
    // can edit this same line while the browser is still composing it.
    const local = copy.getText(name);
    editText(local, el.value, el);
    const caret = anchorAt(local, el.selectionEnd);
    composing.current = null;
    Y.applyUpdate(
      doc,
      Y.encodeStateAsUpdate(copy, Y.encodeStateVector(doc)),
      el,
    );
    copy.destroy();
    if (el.value !== text.toString()) el.value = text.toString();
    const position = resolveAnchor(text, caret);
    if (position !== undefined) el.setSelectionRange(position, position);
    point(caret);
  }
  const title = name === "title";
  return (
    <textarea
      ref={input}
      className="trip-input"
      aria-label={label}
      spellCheck={false}
      rows={1}
      maxLength={title ? 90 : 12000}
      placeholder={
        title
          ? "문서 제목"
          : name === "notes"
            ? "함께 적어 둘 내용을 입력하세요"
            : "일정 입력"
      }
      onInput={(event) => {
        if (!composing.current)
          editText(text, event.currentTarget.value, event.currentTarget);
        mark(event.currentTarget);
      }}
      onFocus={(event) => mark(event.currentTarget)}
      onSelect={(event) => mark(event.currentTarget)}
      onCompositionStart={() => {
        const copy = new Y.Doc();
        Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
        composing.current = copy;
      }}
      onCompositionEnd={(event) => finishComposition(event.currentTarget)}
      onBlur={(event) => finishComposition(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (title && event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "z"
        ) {
          event.preventDefault();
          if (event.shiftKey) undo.current?.redo();
          else undo.current?.undo();
        }
      }}
    />
  );
}
