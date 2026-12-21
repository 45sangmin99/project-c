import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import * as Y from "yjs";
import {
  boardPath,
  anchorAt,
  resolveAnchor,
  askForChanges,
  changes,
  editText,
  receiveChanges,
  snapshot,
  createTripDraft,
} from "../packages/core/board.ts";
import { attachBoard } from "../apps/server/meetingBoard.mjs";

test("같은 문장의 다른 부분을 동시에 바꿔도 두 편집 내용과 한글이 남는다", () => {
  const a = createTripDraft();
  const b = createTripDraft(Y.encodeStateAsUpdate(a));
  const title = a.getText("title").toString();
  editText(a.getText("title"), "✈️ " + title, null);
  editText(b.getText("title"), title + " 함께!", null);
  const sync = (one, other) => {
    const result = receiveChanges(one, askForChanges(other), null);
    assert.ok(receiveChanges(other, result.reply, null).synced);
  };
  sync(a, b);
  sync(b, a);
  assert.deepEqual(a.getText("title").toString(), "✈️ " + title + " 함께!");
  assert.equal(b.getText("title").toString(), a.getText("title").toString());
  const saved = snapshot(a, 1);
  editText(a.getText("title"), "다른 제목", null);
  assert.equal(saved.values.title, b.getText("title").toString());
});

test("다른 화면에서 문장 앞을 편집해도 커서가 같은 글자 뒤에 남는다", () => {
  const first = createTripDraft();
  const other = createTripDraft(Y.encodeStateAsUpdate(first));
  const title = first.getText("title");
  const caret = anchorAt(title, 2);
  const remote = other.getText("title");
  assert.equal(resolveAnchor(remote, caret), 2);
  remote.insert(0, "함께 ");
  assert.equal(resolveAnchor(remote, caret), 5);
  assert.equal(resolveAnchor(other.getText("notes"), caret), undefined);
  assert.equal(resolveAnchor(remote, "??"), undefined);
});

async function serve(t, file) {
  const http = createServer();
  const close = attachBoard(http, file);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const host = "127.0.0.1:" + http.address().port;
  const stop = () => {
    if (http.listening) {
      close();
      http.close();
    }
  };
  t.after(stop);
  return { url: "ws://" + host + boardPath, origin: "http://" + host, stop };
}

function connect(server) {
  const socket = new WebSocket(server.url, { origin: server.origin });
  const doc = new Y.Doc();
  const events = [];
  const publish = () => socket.send(JSON.stringify({ type: "publish" }));
  socket.on("open", () => socket.send(askForChanges(doc)));
  socket.on("message", (message, binary) => {
    if (!binary) {
      events.push(JSON.parse(message.toString()));
      return;
    }
    const { reply, synced } = receiveChanges(doc, message, socket);
    if (reply) socket.send(reply);
    if (synced) socket.send(JSON.stringify({ type: "join" }));
  });
  doc.on("update", (delta, origin) => {
    if (origin !== socket) socket.send(changes(delta));
  });
  return { socket, doc, events, publish };
}

test(
  "두 편집자가 같은 초안과 커서를 보고 문서화한 시점만 버전으로 저장한다",
  { timeout: 9000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "nook-board-"));
    const file = join(dir, "board.json");
    const first = await serve(t, file);
    const a = connect(first);
    const b = connect(first);
    const until = (predicate) =>
      t.waitFor(() => assert.ok(predicate()), { interval: 10, timeout: 3500 });
    await until(
      () =>
        a.events.at(-1)?.peers?.length === 2 &&
        b.events.at(-1)?.peers?.length === 2,
    );
    assert.notEqual(a.events.at(-1).self, b.events.at(-1).self);
    a.socket.send(
      JSON.stringify({ type: "cursor", key: "notes", x: 0.2, y: 0.5 }),
    );
    await until(() =>
      b.events.at(-1).peers.some((peer) => peer.cursor?.key === "notes"),
    );
    const caret = anchorAt(a.doc.getText("title"), 2);
    a.socket.send(JSON.stringify({ type: "cursor", key: "title", caret }));
    await until(() =>
      b.events.at(-1).peers.some((peer) => peer.cursor?.caret === caret),
    );
    a.doc.getText("notes").insert(0, "공항");
    b.doc.getText("notes").insert(0, "렌터카");
    const notes = (c) => c.doc.getText("notes").toString();
    await until(() => notes(a).length === 5 && notes(a) === notes(b));
    a.publish();
    await until(() => a.events.at(-1)?.own && b.events.at(-1)?.own === false);
    const v1 = b.events.at(-1).entry;
    assert.equal(v1.values.notes, notes(a));
    b.publish();
    await until(() => b.events.at(-1)?.own);
    assert.equal(b.events.at(-1).entry.version, 1);
    b.doc.getText("notes").insert(0, "제주 ");
    b.publish();
    await until(() => a.events.at(-1)?.entry?.version === 2);
    assert.equal(a.events.at(-1).entry.values.notes, "제주 " + v1.values.notes);
    a.socket.close();
    await until(() => b.events.at(-1)?.peers?.length === 1);
    b.socket.close();
    first.stop();
    const restarted = await serve(t, file);
    const c = connect(restarted);
    await until(() => c.events.at(-1)?.peers?.length === 1);
    assert.deepEqual(
      c.events[0].documents.map((e) => e.version),
      [2, 1],
    );
    assert.deepEqual(c.events[0].documents[1], v1);
    assert.equal(notes(c), "제주 " + v1.values.notes);
    c.socket.close();
    restarted.stop();
    rmSync(file);
    rmdirSync(dir);
  },
);

test("다른 출처에서 여행 문서에 연결할 수 없다", async (t) => {
  const server = await serve(
    t,
    join(tmpdir(), "nook-test-" + crypto.randomUUID() + ".json"),
  );
  const client = new WebSocket(server.url, { origin: "https://example.org" });
  const [error] = await once(client, "error");
  assert.match(error.message, /403/);
});
