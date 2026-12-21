import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Compass,
  House,
  Mail,
  Menu,
  MessageCircleMore,
  MonitorPlay,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
  Volume2,
  X,
} from "lucide-react";
import {
  type Room,
  type activity,
  people,
} from "../../../packages/core/catalog";
import { Glyph, Modal, useTheme } from "./shared";
import { ServerMembers } from "./ServerMembers";
import { SocialPanel, PanelButtons } from "./SocialPanel";
import type { highlightsFor } from "./Highlights";
import { Chat, type ChatTabs } from "./Chat";
import { SideChannels } from "./SideChannels";
import { DocumentTabs, TripDocuments } from "./TripWorkspace";
import { ShareStage } from "./ShareStage";
import { useTripBoard } from "./useTripBoard";
import { meetingChannel, meetingRoom } from "../../../packages/core/meeting";
import type { useAssistant } from "./Assistant";
import { Directory, onlineFriends, type ServerPage } from "./Directory";
import { AudioControls, NewChannel, type VoiceState, Voice } from "./Voice";

type Props = {
  voice: VoiceState;
  clips: ReturnType<typeof highlightsFor>;
  covered: boolean;
  page: ServerPage;
  select: (page: ServerPage) => void;
  room: Room;
  rooms: Room[];
  enter: (room: Room) => void;
  history: (id: number) => void;
  preview: (item: (typeof activity)[number]) => void;
  tabs: ChatTabs;
  ai: ReturnType<typeof useAssistant>;
  children: ReactNode;
};

function Star({ filled = false }: { filled?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" width="22" height="22">
      {filled ? (
        <path
          fill="currentColor"
          d="M16 0Q21 11 32 16 21 21 16 32 11 21 0 16 11 11 16 0Z"
        />
      ) : (
        <path
          stroke="currentColor"
          strokeWidth="2.1"
          fill="none"
          strokeLinejoin="round"
          d="M16 2C18 13 19 14 30 16C19 18 18 19 16 30C14 19 13 18 2 16C13 14 14 13 16 2Z"
        />
      )}
    </svg>
  );
}

function ServerPicker({
  room,
  rooms,
  enter,
}: Pick<Props, "room" | "rooms" | "enter">) {
  const [open, toggle] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!picker.current?.contains(e.target as Node)) toggle(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="server-picker"
      ref={picker}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          toggle(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        className="server-toggle"
        title={room.name + " · 서버 전환"}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Glyph server id={room.art} size={38} />
        <span>{room.name}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div
          className="server-popover server-options"
          role="group"
          aria-label="서버 전환"
        >
          {rooms.map((r) => (
            <button
              key={r.id}
              aria-current={room.id === r.id ? "page" : undefined}
              onClick={() => {
                toggle(false);
                enter(r);
              }}
            >
              <Glyph id={r.art} server size={26} />
              <span>{r.name}</span>
              {room.id === r.id && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Welcome({ open }: { open: () => void }) {
  const first = onlineFriends[0];
  return (
    <div className="agent-welcome">
      <h1>RAON</h1>
      {first && (
        <button className="agent-activity" onClick={open}>
          <span className="online-portrait">
            <Glyph id={first.id} size={96} />
          </span>
          <span>
            {first.name}
            {onlineFriends.length > 1
              ? " 외 " + (onlineFriends.length - 1) + "명이"
              : " 님이"}{" "}
            활동 중입니다.
          </span>
        </button>
      )}
    </div>
  );
}

const shortcuts = [
  { id: "friends", label: "친구", Icon: Users },
  { id: "messages", label: "메시지", Icon: MessageCircleMore },
  { id: "channels", label: "내 채널", Icon: Volume2 },
  { id: "explore", label: "채널 탐색", Icon: Compass },
  { id: "search", label: "통합 검색", Icon: Search },
] as const;

export function ServerShell({
  voice,
  clips,
  covered,
  page,
  select,
  room,
  rooms,
  enter,
  history,
  preview,
  tabs,
  ai,
  children,
}: Props) {
  const menu = useRef<HTMLDialogElement>(null);
  const directoryField = useRef<HTMLInputElement>(null);
  const [query, change] = useState("");
  const [settings, configure] = useState(false);
  const { dark, action, toggle } = useTheme();
  const panel = ai.panel;
  const travel = room.id === meetingRoom.id;
  const board = useTripBoard(travel);
  const [version, chooseVersion] = useState<number>();
  const entry = board.documents.find((doc) => doc.version === version);
  const live = voice.all.some((channel) => channel.id === meetingChannel.id);
  const sharing = page === "screen";
  const reading = page === "documents";
  function documents(saved?: number) {
    chooseVersion(saved);
    go("documents");
  }
  function share() {
    tabs.openDirect(null);
    go("screen");
  }
  const documentProps = {
    board,
    entry,
    open: documents,
    chat: () => message(null),
  };
  function showMembers() {
    panel.open("people");
  }
  const current =
    page === "online"
      ? "friends"
      : page === "activity" || page === "members"
        ? "explore"
        : page;
  function go(next: ServerPage, text = "") {
    change(text);
    if (next === "agent") ai.launch();
    else ai.hide();
    select(next === "agent" && ai.hasBrief ? "messages" : next);
    menu.current?.close();
  }
  function message(id: number | null) {
    tabs.openDirect(id);
    go("messages");
  }
  function activate(next: ServerPage) {
    if (next === "messages") message(null);
    else go(next);
  }
  const navigation = (
    <>
      <nav className="server-rail" aria-label="주 메뉴">
        <a className="emblem server-home" href="#/" aria-label="홈" title="홈">
          <House size={21} fill="currentColor" />
        </a>
        <div className="server-shortcuts">
          <a
            href="#/dm"
            title="개인 DM"
            aria-label="개인 DM"
            className="dm-entry"
          >
            <Mail size={21} />
          </a>
          <button
            aria-current={page === "agent" ? "page" : undefined}
            aria-label="RAON 에이전트"
            title="RAON 에이전트"
            onClick={() => go("agent")}
          >
            <Star filled />
          </button>
          {shortcuts.map(({ id, label, Icon }) => (
            <button
              key={id}
              title={label}
              aria-label={label}
              aria-current={current === id ? "page" : undefined}
              onClick={() => activate(id)}
            >
              <Icon size={22} />
            </button>
          ))}
        </div>
        <button aria-label="설정" title="설정" onClick={() => configure(true)}>
          <Settings size={22} />
        </button>
      </nav>
      <aside className="server-sidebar" aria-label="친구와 채널">
        <div className="server-context">
          <ServerPicker room={room} rooms={rooms} enter={enter} />
          {ai.compact && (
            <button
              type="button"
              className="circle"
              aria-label="서버 메뉴 닫기"
              onClick={() => menu.current?.close()}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="server-sections">
          <SideChannels
            tabs={tabs}
            active={page === "messages" || reading || sharing}
            chat={() => message(null)}
          />
          <section>
            <h2>
              <button onClick={() => go("channels")}>음성 채널</button>
              <button
                title="채널 만들기"
                aria-label="채널 만들기"
                onClick={() => voice.create(true)}
              >
                <Plus size={17} />
              </button>
            </h2>
            <Voice voice={voice} history={history} share={share} />
          </section>
          <section className="server-explore">
            <h2>채널 탐색</h2>
            {ai.compact ? (
              <button
                className="server-search"
                onClick={() => {
                  go("explore");
                  requestAnimationFrame(() => directoryField.current?.focus());
                }}
              >
                <Search size={16} />
                채널 검색
              </button>
            ) : (
              <label className="server-search">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="채널 검색"
                  placeholder="채널 검색"
                  value={page === "explore" ? query : ""}
                  onChange={(e) => {
                    if (page !== "explore") {
                      ai.hide();
                      select("explore");
                    }
                    change(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") go("explore", e.currentTarget.value);
                  }}
                />
              </label>
            )}
            <button
              className="server-row"
              aria-current={current === "explore" ? "page" : undefined}
              onClick={() => go("explore")}
            >
              <Compass />
              인기 채널 둘러보기
            </button>
          </section>
        </div>
        <div className="server-account">
          <button className="server-profile" onClick={() => configure(true)}>
            <span className="online-portrait">
              <Glyph id={0} size={32} />
            </span>
            {people[0].name}
          </button>
          <AudioControls voice={voice} />
        </div>
      </aside>
    </>
  );
  return (
    <div className="server-shell" data-folded={panel.folded}>
      {ai.compact ? (
        <>
          <header className="server-mobile">
            <a className="server-home" href="#/" aria-label="홈" title="홈">
              <House size={19} fill="currentColor" />
            </a>
            <button
              className="server-menu-toggle"
              aria-label="서버 메뉴 열기"
              aria-haspopup="dialog"
              onClick={() => menu.current?.showModal()}
            >
              <Menu size={21} />
              <span>{room.name}</span>
            </button>
            <button
              aria-label="AI 채팅 열기"
              aria-current={ai.open ? "page" : undefined}
              onClick={() => ai.launch()}
            >
              <Star filled />
            </button>
            <button
              aria-label="메시지"
              aria-current={
                page === "messages" && (!ai.single || panel.folded)
                  ? "page"
                  : undefined
              }
              onClick={() => message(null)}
            >
              <MessageCircleMore size={20} />
            </button>
            <PanelButtons state={panel} server />
            <a
              className="dm-entry"
              href="#/dm"
              aria-label="개인 DM"
              title="개인 DM"
            >
              <Mail size={20} />
            </a>
          </header>
          <dialog
            className="server-menu"
            aria-label="서버 메뉴"
            ref={menu}
            onClick={(e) => {
              if (e.target === e.currentTarget) menu.current?.close();
            }}
          >
            {navigation}
          </dialog>
        </>
      ) : (
        navigation
      )}
      <main className="server-content">
        <div className="chat-slot" hidden={page !== "messages" && !reading}>
          <Chat
            key={tabs.direct ?? "channels"}
            room={room}
            tabs={tabs}
            ai={ai}
            showMembers={showMembers}
            share={share}
            voice={voice}
            workspace={
              travel && tabs.direct === null
                ? {
                    navigation: (
                      <DocumentTabs
                        {...documentProps}
                        channel={tabs.channel.name}
                        reading={reading}
                      />
                    ),
                    content: reading ? (
                      <TripDocuments
                        key={entry?.version ?? "library"}
                        {...documentProps}
                      />
                    ) : undefined,
                    action: reading ? (
                      <button
                        type="button"
                        className="trip-return"
                        onClick={share}
                        title={live ? "공유 화면" : "초안 편집"}
                        aria-label={live ? "공유 화면" : "초안 편집"}
                      >
                        <MonitorPlay size={16} />
                        <span>{live ? "공유 화면" : "초안 편집"}</span>
                      </button>
                    ) : undefined,
                  }
                : undefined
            }
          />
        </div>
        {sharing ? (
          <ShareStage
            board={board}
            voice={voice}
            chat={documentProps.chat}
            saved={documents}
          />
        ) : (
          !reading &&
          page !== "messages" &&
          page !== "agent" && (
            <Directory
              field={directoryField}
              page={page}
              go={go}
              room={room}
              voice={voice}
              tabs={tabs}
              query={query}
              change={change}
              history={history}
              preview={preview}
              message={message}
            />
          )
        )}
        {page === "agent" && <Welcome open={() => go("online")} />}
      </main>
      <SocialPanel
        assistant={children}
        launchAI={() => ai.launch()}
        state={panel}
        clips={clips}
        label="멤버"
        count={room.members.length + 1}
        enter={showMembers}
        covered={covered || voice.creating || settings}
      >
        <ServerMembers room={room} voice={voice} />
      </SocialPanel>
      {voice.creating && <NewChannel voice={voice} />}
      {settings && (
        <Modal title="설정" onClose={() => configure(false)}>
          <div className="server-settings">
            <button className="option" onClick={toggle}>
              {dark ? <Sun size={19} /> : <Moon size={19} />}
              {action}
            </button>
            <div className="between">
              음성 설정
              <AudioControls voice={voice} />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
