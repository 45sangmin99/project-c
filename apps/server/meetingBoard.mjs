import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { encodeStateAsUpdate } from "yjs";
import {
  askForChanges,
  boardPath,
  changes,
  createTripDraft,
  receiveChanges,
  resolveAnchor,
  snapshot,
  tripFields,
} from "../../packages/core/board.ts";

const local = fileURLToPath(new URL("../../.nook/jeju.json", import.meta.url));

// A single local demo board. Presence only lives for the WebSocket connection.
export function attachBoard(
  http,
  file = process.env.NOOK_BOARD_DIR
    ? join(process.env.NOOK_BOARD_DIR, "jeju.json")
    : local,
) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  let stored;
  try {
    stored = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const doc = createTripDraft(stored && Buffer.from(stored.draft, "base64"));
  let documents = stored?.documents ?? [];
  const editors = new Map();
  let pending;

  function send(socket, payload) {
    if (socket.readyState === WebSocket.OPEN)
      socket.send(
        payload instanceof Uint8Array ? payload : JSON.stringify(payload),
      );
  }
  function persist(history) {
    const draft = Buffer.from(encodeStateAsUpdate(doc)).toString("base64");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + ".tmp", JSON.stringify({ draft, documents: history }));
    renameSync(file + ".tmp", file);
    clearTimeout(pending);
    pending = undefined;
  }
  function flush() {
    if (!pending) return;
    try {
      persist(documents);
    } catch {
      for (const socket of hub.clients)
        send(socket, {
          type: "error",
          message: "초안을 저장할 수 없어요. 저장 공간을 확인해 주세요.",
        });
    }
  }
  doc.on("update", (update, origin) => {
    const payload = changes(update);
    for (const peer of hub.clients) if (peer !== origin) send(peer, payload);
    clearTimeout(pending);
    pending = setTimeout(flush, 240);
  });

  function publish(socket) {
    const entry = snapshot(doc, (documents[0]?.version ?? 0) + 1);
    if (!entry.values.title.trim())
      return send(socket, {
        type: "error",
        message: "문서 제목을 입력해 주세요.",
      });
    if (JSON.stringify(entry.values) === JSON.stringify(documents[0]?.values))
      return send(socket, {
        type: "published",
        entry: documents[0],
        own: true,
      });
    const next = [entry, ...documents];
    try {
      persist(next);
    } catch {
      return send(socket, {
        type: "error",
        message:
          "문서가 저장되지 않았어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.",
      });
    }
    documents = next;
    for (const peer of hub.clients)
      send(peer, { type: "published", entry, own: peer === socket });
  }
  function presence() {
    const peers = Array.from(editors.values());
    for (const [socket, editor] of editors)
      send(socket, { type: "presence", self: editor.slot, peers });
  }
  function leave(socket) {
    if (editors.delete(socket)) presence();
  }
  function action(socket, message) {
    if (message.type === "leave") return leave(socket);
    if (message.type === "join") {
      let slot = 0;
      const used = new Set(
        Array.from(editors.values(), (editor) => editor.slot),
      );
      while (used.has(slot)) slot++;
      if (!editors.has(socket)) editors.set(socket, { slot });
      return presence();
    }
    const editor = editors.get(socket);
    if (!editor) return;
    if (message.type === "publish") return publish(socket);
    if (message.type !== "cursor") return;
    const { key, x, y, caret } = message;
    if (!tripFields.some((field) => field.key === key)) return;
    if (typeof caret === "string" && caret.length <= 128) {
      if (resolveAnchor(doc.getText(key), caret) === undefined) return;
      editor.cursor = { key, caret };
    } else if (
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      x >= 0 &&
      x <= 1 &&
      y >= 0 &&
      y <= 1
    ) {
      editor.cursor = { key, x, y };
    } else return;
    presence();
  }

  function upgrade(req, socket, head) {
    if (req.url !== boardPath) return;
    const { host, origin } = req.headers;
    if (
      !host ||
      (origin !== "http://" + host && origin !== "https://" + host)
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    hub.handleUpgrade(req, socket, head, (client) => {
      client.on("error", () => client.terminate());
      client.on("close", () => {
        leave(client);
        if (!hub.clients.size) flush();
      });
      client.on("message", (data, binary) => {
        try {
          if (!binary) return action(client, JSON.parse(data.toString()));
          const { reply } = receiveChanges(doc, data, client);
          if (reply) send(client, reply);
        } catch {
          client.close(1003, "Invalid board message");
        }
      });
      send(client, { type: "history", documents });
      send(client, askForChanges(doc));
    });
  }
  http.on("upgrade", upgrade);
  function close() {
    http.off("upgrade", upgrade);
    http.off("close", close);
    for (const socket of hub.clients) socket.terminate();
    flush();
    clearTimeout(pending);
    pending = undefined;
    hub.close();
    doc.destroy();
  }
  http.once("close", close);
  return close;
}
