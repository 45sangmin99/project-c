import { useState, useEffect, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { people, rooms, type Room } from "../../../packages/core/catalog";
import { ThemeProvider, useStored } from "./shared";
import { Home } from "./Home";
import { meetingLink, meetingRoom } from "../../../packages/core/meeting";
import { MeetingProvider, liveMeetingRoom, useMeeting } from "./MeetingSession";
import { Lounge } from "./Lounge";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "./theme.css";
import "./styles.css";
import "./room.css";
import "./chat.css";
import "./assistant.css";
import "./shell.css";
import "./server.css";
import "./home.css";
import "./highlights.css";
import "./direct.css";

function App() {
  const [custom, update] = useStored<Room[]>("rooms", []);
  const { coordination } = useMeeting();
  const all = [...rooms, ...custom].map((r) =>
    r === meetingRoom && !coordination ? liveMeetingRoom : r,
  );
  const [selection, select] = useState({ friends: 0, servers: 0 });
  const [hash, setHash] = useState(location.hash);
  const dmRoute = hash.match(/^#\/dm(?:\/(\d+))?$/);
  const id = Number(dmRoute?.[1]);
  const direct = dmRoute ? (people[id] ? id : 0) : undefined;
  const active = all.find((r) =>
    hash === meetingLink
      ? r.id === meetingRoom.id
      : "#/server/" + r.id === hash,
  );
  useEffect(() => {
    const change = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.title = active
      ? active.name + " · nook"
      : direct !== undefined
        ? "개인 DM · nook"
        : "nook · 내 아지트";
    if (active)
      select((prev) => ({
        ...prev,
        servers: all.findIndex((r) => r.id === active.id),
      }));
  }, [active, direct]);
  function enter(room: Room) {
    location.hash = "/server/" + room.id;
  }
  if (active)
    return <Lounge key={active.id} room={active} rooms={all} enter={enter} />;
  return (
    <Home
      key={direct === undefined ? "home" : "dm"}
      direct={direct}
      rooms={all}
      enter={enter}
      selection={selection}
      select={select}
      create={(name) => {
        const room = {
          id: crypto.randomUUID(),
          name,
          art: all.length % 12,
          members: [],
          voice: [],
        };
        update([...custom, room]);
        select({ ...selection, servers: all.length });
      }}
    />
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <MeetingProvider>
        <App />
      </MeetingProvider>
    </ThemeProvider>
  </StrictMode>,
);
