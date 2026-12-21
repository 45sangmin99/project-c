import { useCallback, useState, type ReactNode } from "react";
import {
  Clapperboard,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Users,
} from "lucide-react";
import { type Room } from "../../../packages/core/catalog";
import { Highlights, type highlightsFor } from "./Highlights";
import { Modal } from "./shared";

type Panel = "clips" | "people" | "ai";
export function useSocialPanel(
  initial: Panel = "clips",
  initiallyFolded = false,
) {
  const [folded, fold] = useState(initiallyFolded);
  const [tab, choose] = useState<Panel>(initial);
  const [overlay, show] = useState<"clips" | "people" | null>(null);
  const open = useCallback((next: Panel) => {
    show(null);
    fold(false);
    choose(next);
  }, []);
  return { folded, fold, tab, open, overlay, show, close: () => show(null) };
}

type Props = {
  state: ReturnType<typeof useSocialPanel>;
  clips: ReturnType<typeof highlightsFor>;
  label: "친구" | "멤버";
  count: number;
  enter: (room: Room) => void;
  covered: boolean;
  assistant?: ReactNode;
  launchAI?: () => void;
  children: ReactNode;
};

export function SocialPanel({
  state,
  clips,
  label,
  count,
  enter,
  covered,
  assistant,
  launchAI,
  children,
}: Props) {
  const { folded, fold, tab, open, overlay, show, close } = state;
  const listName = label === "친구" ? "친구 목록" : "서버 멤버 목록";
  const total =
    label === "친구" ? "친구 " + count + "명 접속" : "멤버 " + count + "명";
  return (
    <aside
      className="home-friends"
      aria-label={
        assistant ? "AI 채팅, 하이라이트와 멤버" : "하이라이트와 " + label
      }
    >
      <div className="panel-tabs">
        {!folded && (
          <>
            {assistant && (
              <button
                aria-pressed={tab === "ai"}
                onClick={launchAI}
                className="panel-ai"
              >
                <Sparkles size={17} /> AI 채팅
              </button>
            )}
            <button
              aria-pressed={tab === "clips"}
              onClick={() => open("clips")}
            >
              <Clapperboard size={18} />
              AI 하이라이트
            </button>
            <button
              aria-label={listName}
              title={total}
              aria-pressed={tab === "people"}
              onClick={() => open("people")}
            >
              <Users size={18} />
              {label}
              <span>{count}</span>
            </button>
          </>
        )}
        <button
          className="fold-panel"
          aria-label={folded ? "오른쪽 메뉴 펼치기" : "오른쪽 메뉴 접기"}
          title={folded ? "펼치기" : "접기"}
          aria-expanded={!folded}
          onClick={() => fold(!folded)}
        >
          {folded ? (
            <PanelRightOpen size={18} />
          ) : (
            <PanelRightClose size={18} />
          )}
        </button>
      </div>
      {folded && (
        <div className="panel-quick">
          {assistant && (
            <button aria-label="AI 채팅" title="AI 채팅" onClick={launchAI}>
              <Sparkles size={19} />
            </button>
          )}
          <button
            aria-label="AI 하이라이트"
            title="AI 하이라이트"
            onClick={() => open("clips")}
          >
            <Clapperboard size={20} />
          </button>
          <button
            aria-label={listName}
            title={listName}
            onClick={() => open("people")}
          >
            <Users size={20} />
          </button>
        </div>
      )}
      {assistant}
      <Highlights
        server={label === "멤버"}
        visible={(!folded && tab === "clips") || overlay === "clips"}
        clips={clips}
        enter={enter}
        expanded={overlay === "clips"}
        expand={() => show("clips")}
        close={close}
        covered={covered || overlay === "people"}
      />
      {!folded && tab === "people" && overlay !== "people" && (
        <div className="home-scroll-friends" aria-label={listName}>
          {children}
        </div>
      )}
      {overlay === "people" && (
        <Modal title={listName} onClose={close}>
          {children}
        </Modal>
      )}
    </aside>
  );
}

export function PanelButtons({
  state,
  server = false,
}: {
  state: Props["state"];
  server?: boolean;
}) {
  const people = server ? "서버 멤버 목록" : "친구 목록";
  return (
    <>
      <button
        className="home-only-small"
        aria-label="AI 하이라이트"
        aria-pressed={
          server ? !state.folded && state.tab === "clips" : undefined
        }
        title="AI 하이라이트"
        onClick={() => (server ? state.open("clips") : state.show("clips"))}
      >
        <Clapperboard size={19} />
      </button>
      <button
        className="home-only-small"
        title={people}
        aria-label={people}
        aria-pressed={
          server ? !state.folded && state.tab === "people" : undefined
        }
        onClick={() => (server ? state.open("people") : state.show("people"))}
      >
        <Users size={19} />
      </button>
    </>
  );
}
