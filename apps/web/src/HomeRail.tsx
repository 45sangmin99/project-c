import { useLayoutEffect, useRef, type ReactNode } from "react";
import { House, MessageCircleMore, Moon, Plus, Sun } from "lucide-react";
import type { Room } from "../../../packages/core/catalog";
import { Glyph, useTheme } from "./shared";

export function HomeRail({
  rooms,
  add,
  enter,
  direct,
  children,
}: {
  rooms: Room[];
  add: () => void;
  enter: (room: Room) => void;
  direct: boolean;
  children?: ReactNode;
}) {
  const { dark, action, toggle } = useTheme();
  const serverList = useRef<HTMLDivElement>(null);
  const serverCount = useRef(rooms.length);
  useLayoutEffect(() => {
    if (rooms.length > serverCount.current) {
      const last = serverList.current?.lastElementChild;
      if (last instanceof HTMLElement) last.focus();
    }
    serverCount.current = rooms.length;
  }, [rooms.length]);

  return (
    <nav className="home-servers" aria-label="서버 목록">
      <a
        className="home-start"
        href={direct ? "#/" : "#/dm"}
        title={direct ? "메인 화면으로 돌아가기" : "개인 DM"}
        aria-label={direct ? "메인 화면으로 돌아가기" : "개인 DM"}
      >
        {direct ? (
          <House size={21} fill="currentColor" />
        ) : (
          <MessageCircleMore size={24} />
        )}
      </a>
      <div className="home-server-list" ref={serverList}>
        {rooms.map((r) => (
          <button
            className="server-shortcut"
            aria-label={r.name + " 서버 입장"}
            title={r.name}
            key={r.id}
            onClick={() => enter(r)}
          >
            <span>
              <Glyph server id={r.art} size={36} />
              {r.voice.length > 0 && (
                <b title={r.voice.length + "명 대화 중"}>{r.voice.length}</b>
              )}
            </span>
            <small>{r.name}</small>
          </button>
        ))}
      </div>
      <div className="home-tools">
        <button aria-label="서버 추가" title="서버 추가" onClick={add}>
          <Plus size={19} />
        </button>
        <button aria-label={action} title={action} onClick={toggle}>
          {dark ? <Sun size={18} /> : <Moon size={17} />}
        </button>
        {children}
      </div>
    </nav>
  );
}
