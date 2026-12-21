import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type CSSProperties,
  type RefObject,
  type ReactNode,
} from "react";
import { X, Sparkles, ArrowUp, ExternalLink, Moon, Sun } from "lucide-react";
import { host } from "../../../packages/platform/host";
export { Glyph } from "../../../packages/ui/Glyph";

export const image = (id: number) =>
  import.meta.env.BASE_URL + "games/" + id + ".jpg";
export function useStored<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => {
    try {
      const raw = host.read("nook." + key);
      return raw === null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      host.write("nook." + key, JSON.stringify(value));
    } catch {
      console.warn("Local storage unavailable");
    }
  }, [value, key]);
  return [value, set] as const;
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  side = false,
  initialFocus,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  side?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    initialFocus?.current?.focus({ preventScroll: true });
    return () => node.close();
  }, [initialFocus]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={side ? "tools-heading" : "heading"}
      className={wide ? "wide" : side ? "assistant-drawer" : ""}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <div className="between">
          <h2 id={side ? "tools-heading" : "heading"}>{title}</h2>
          <button className="circle" aria-label="닫기" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Steam({ id, spec = false }: { id: number; spec?: boolean }) {
  return (
    <button
      className={spec ? "text-link" : "primary"}
      onClick={() => host.openSteam(id, spec)}
    >
      {spec ? "Steam 사양" : "Steam에서 보기"} <ExternalLink size={15} />
    </button>
  );
}
type PromptProps = {
  placeholder: string;
  hints: string[];
  submit: (q: string) => ReactNode;
};
export function Prompt({ placeholder, hints, submit }: PromptProps) {
  const [value, setValue] = useState(""),
    [open, setOpen] = useState(false),
    [result, setResult] = useState<ReactNode>(null);
  const box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  function run(q: string) {
    const cmd = q.trim().replace(/^\//, "");
    if (!cmd) {
      setOpen(true);
      setResult(null);
      input.current?.focus();
      return;
    }
    const response = submit(cmd);
    setValue("");
    setResult(response);
    setOpen(!!response);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]:not(.assistant-drawer)")
      ) {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
        setResult(null);
      }
    };
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  return (
    <div className="dock" ref={box}>
      {open && (
        <section className="suggest" aria-label="빠른 요청">
          <div className="between">
            <b>{result ? "요청 결과" : "바로가기"}</b>
            <button
              className="circle"
              aria-label="닫기"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
          {result ? (
            <div className="results" onClick={() => setOpen(false)}>
              {result}
            </div>
          ) : (
            hints.map((h) => (
              <button className="option" key={h} onClick={() => run(h)}>
                <Sparkles size={15} />
                {h}
              </button>
            ))
          )}
        </section>
      )}
      <form
        className="prompt"
        onSubmit={(e) => {
          e.preventDefault();
          run(value);
        }}
      >
        <button
          type="button"
          className="circle"
          aria-label="요청 예시"
          aria-expanded={open}
          onClick={() => {
            setResult(null);
            setOpen(!open || !!result);
            input.current?.focus();
          }}
        >
          <Sparkles size={22} fill="currentColor" />
        </button>
        <input
          ref={input}
          autoComplete="off"
          aria-label="프롬프트"
          value={value}
          maxLength={300}
          placeholder={placeholder}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(e.target.value === "/");
            setResult(null);
          }}
        />
        <button type="submit" className="circle primary" aria-label="보내기">
          <ArrowUp size={22} />
        </button>
      </form>
    </div>
  );
}
function fitDraft(input: HTMLTextAreaElement) {
  input.style.height = "auto";
  input.style.height = input.scrollHeight + "px";
}

// A narrower column can wrap both the draft and the messages above it.
export function useChatLayout(
  log: RefObject<HTMLDivElement | null>,
  field: RefObject<HTMLTextAreaElement | null>,
  draft: string,
  layout: "column" | "sheet" | "closed" | "intro" = "column",
) {
  useLayoutEffect(() => {
    if (field.current) fitDraft(field.current);
  }, [field, draft, layout]);
  useLayoutEffect(() => {
    const el = log.current,
      input = field.current;
    if (!el || !input) return;
    let width = el.clientWidth;
    let height = el.clientHeight;
    const isLastLineVisible = () =>
      el.scrollHeight - el.clientHeight - el.scrollTop < 3;
    let atEnd = isLastLineVisible();
    const remember = () => {
      // A layout change can fire scroll before the resize notification.
      if (width === el.clientWidth && height === el.clientHeight)
        atEnd = isLastLineVisible();
    };
    const observer = new ResizeObserver(() => {
      if (width !== el.clientWidth) fitDraft(input);
      width = el.clientWidth;
      height = el.clientHeight;
      if (atEnd && layout !== "intro") el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    el.addEventListener("scroll", remember);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", remember);
    };
  }, [log, field, layout]);
}

export function arcPosition(index: number, count: number) {
  return { "--slot": index - (count - 1) / 2 } as CSSProperties;
}

type Theme = "light" | "dark";
const themeKey = "nook.theme";
const ThemeContext = createContext<{
  dark: boolean;
  action: string;
  toggle: () => void;
} | null>(null);

function initialTheme(): Theme {
  try {
    // Older builds stored a separate choice on the home screen.
    const stored = host.read(themeKey) ?? host.read("nook.homeTheme");
    return stored && JSON.parse(stored) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(initialTheme);
  const dark = theme === "dark";
  const action = dark ? "라이트 모드로 전환" : "다크 모드로 전환";

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(root).getPropertyValue("--surface").trim(),
      );
  }, [theme]);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === themeKey || event.key === null)
        setTheme(initialTheme());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function toggle() {
    const next = dark ? "light" : "dark";
    setTheme(next);
    try {
      host.write(themeKey, JSON.stringify(next));
    } catch {
      // The in-memory preference still follows navigation when storage is disabled.
    }
  }

  return (
    <ThemeContext.Provider value={{ dark, action, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw Error("Missing ThemeProvider");
  return value;
}

export function Brand() {
  const { dark, action, toggle } = useTheme();
  return (
    <div className="identity">
      <a href="#/" className="brand" aria-label="nook 홈">
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <rect x="1" y="9" width="5" height="15" rx="2.5" />
          <rect x="9" y="3" width="5" height="26" rx="2.5" />
          <rect x="17" y="6" width="5" height="20" rx="2.5" />
          <rect x="25" y="11" width="5" height="10" rx="2.5" />
        </svg>
        nook
      </a>
      <button
        type="button"
        className="theme-toggle"
        title={action}
        aria-label={action}
        onClick={toggle}
      >
        {dark ? <Sun size={18} /> : <Moon size={17} />}
      </button>
    </div>
  );
}
