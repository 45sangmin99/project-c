import { useState, useEffect, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { rooms, type Room } from "../../../packages/core/catalog";
import { useStored } from "./shared";
import { Home } from "./Home";
import { Lounge } from "./Lounge";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "./theme.css";
import "./styles.css";
import "./room.css";
import "./chat.css";
import "./assistant.css";

function App() {
  const [custom, update] = useStored<Room[]>("rooms", []);
  const all = [...rooms, ...custom];
  const [selection, select] = useState({ friends: 0, servers: 0 });
  const [hash, setHash] = useState(location.hash);
  const active = all.find((r) => "#/server/" + r.id === hash);
  useEffect(() => {
    const change = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.title = active ? active.name + " · nook" : "nook · 내 아지트";
    if (active)
      select((prev) => ({
        ...prev,
        servers: all.findIndex((r) => r.id === active.id),
      }));
  }, [active]);
  function enter(room: Room) {
    location.hash = "/server/" + room.id;
  }
  if (active) return <Lounge key={active.id} room={active} enter={enter} />;
  return (
    <Home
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
    <App />
  </StrictMode>,
);
