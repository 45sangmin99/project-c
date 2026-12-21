import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import {
  askForChanges,
  boardPath,
  changes,
  receiveChanges,
  type BoardEvent,
  type BoardPointer,
  type Peer,
  type TripSnapshot,
} from "../../../packages/core/board";

export function useTripBoard(enabled: boolean) {
  const [doc] = useState(() => new Y.Doc());
  const [socket, connect] = useState<WebSocket | null>(null);
  const [documents, update] = useState<TripSnapshot[]>([]);
  const [failure, report] = useState("");
  const [saving, wait] = useState(false);
  const pending = useRef<((entry: TripSnapshot | null) => void) | null>(null);

  function finish(entry: TripSnapshot | null) {
    pending.current?.(entry);
    pending.current = null;
    wait(false);
  }

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let retry: number;
    let delay = 800;
    let active: WebSocket;
    const url = new URL(boardPath, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";

    function start() {
      const ws = new WebSocket(url);
      active = ws;
      ws.binaryType = "arraybuffer";
      ws.onopen = () => ws.send(askForChanges(doc));
      ws.onmessage = (event) => {
        if (disposed || ws.readyState !== WebSocket.OPEN) return;
        if (event.data instanceof ArrayBuffer) {
          const { reply, synced } = receiveChanges(
            doc,
            new Uint8Array(event.data),
            ws,
          );
          if (reply) ws.send(reply);
          if (synced) {
            connect(ws);
            delay = 800;
            report("");
          }
          return;
        }
        const message: BoardEvent = JSON.parse(event.data);
        if (message.type === "history") update(message.documents);
        if (message.type === "published") {
          const { entry } = message;
          update((items) => [
            entry,
            ...items.filter((item) => item.version !== entry.version),
          ]);
          if (message.own) finish(entry);
        }
        if (message.type === "error") {
          report(message.message);
          finish(null);
        }
      };
      ws.onclose = () => {
        if (disposed) return;
        connect(null);
        finish(null);
        report("연결이 끊겨 다시 연결하고 있어요. 이 화면을 유지해 주세요.");
        retry = window.setTimeout(start, delay);
        delay = Math.min(10000, delay * 2);
      };
    }
    function broadcast(delta: Uint8Array, origin: unknown) {
      if (active.readyState === WebSocket.OPEN && origin !== active)
        active.send(changes(delta));
    }
    // Avoid opening duplicate sockets during React's strict-mode mount check.
    retry = window.setTimeout(start, 0);
    doc.on("update", broadcast);
    return () => {
      disposed = true;
      clearTimeout(retry);
      doc.off("update", broadcast);
      pending.current = null;
      active?.close();
    };
  }, [enabled, doc]);

  async function publish() {
    if (!socket || socket.readyState !== WebSocket.OPEN || pending.current)
      return null;
    report("");
    wait(true);
    return new Promise<TripSnapshot | null>((resolve) => {
      pending.current = resolve;
      socket.send(JSON.stringify({ type: "publish" }));
    });
  }
  return { doc, socket, documents, saving, publish, failure };
}
export type TripBoard = ReturnType<typeof useTripBoard>;

// Cursor traffic is ephemeral and never written to the shared document.
export function useEditors(socket: WebSocket | null) {
  const [session, show] = useState<{ self: number; peers: Peer[] }>({
    self: 0,
    peers: [],
  });
  const last = useRef(0);
  useEffect(() => {
    if (!socket) return;
    const receive = (event: MessageEvent) => {
      if (typeof event.data !== "string") return;
      const payload: BoardEvent = JSON.parse(event.data);
      if (payload.type === "presence") show(payload);
    };
    socket.addEventListener("message", receive);
    socket.send(JSON.stringify({ type: "join" }));
    return () => {
      socket.removeEventListener("message", receive);
      if (socket.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ type: "leave" }));
    };
  }, [socket]);

  function move(cursor: BoardPointer, immediate = false) {
    const now = performance.now();
    if (
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      (!immediate && now - last.current < 45)
    )
      return;
    last.current = now;
    socket.send(JSON.stringify({ type: "cursor", ...cursor }));
  }
  return { ...session, move };
}
