import * as Y from "yjs";
import * as sync from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { simpleDiffString } from "lib0/diff";
import { fromBase64, toBase64 } from "lib0/buffer";

export const boardPath = "/api/boards/room-6/meeting";
export const tripFields = [
  { key: "title", label: "문서 제목", value: "제주 여행 계획서" },
  {
    key: "arrival",
    label: "첫째 날",
    value:
      "제주공항에서 다 같이 만나 렌터카 받기\n함덕 해변 산책 후 흑돼지 저녁",
  },
  {
    key: "island",
    label: "둘째 날",
    value:
      "오전에 성산항에서 우도행 배 타기\n자전거로 섬 한 바퀴 · 땅콩 아이스크림",
  },
  {
    key: "last",
    label: "셋째 날",
    value: "숙소 체크아웃 → 기념품 쇼핑 → 렌터카 반납",
  },
  {
    key: "todo",
    label: "다음 회의 전까지",
    value:
      "Alex · 제주 도착 시간 공유\nLily · 함덕 숙소 두 곳 비교\nBen · 7인승 렌터카 견적 확인",
  },
  { key: "notes", label: "메모", value: "" },
] as const;
export type TripKey = (typeof tripFields)[number]["key"];
export type TripSnapshot = {
  version: number;
  createdAt: number;
  values: Record<TripKey, string>;
};
export type BoardPointer = { key: TripKey } & (
  { x: number; y: number } | { caret: string }
);

// Point at a character, so edits before it and different viewport widths
// do not move the caret away from the text the author is editing.
export function anchorAt(text: Y.Text, index: number) {
  const anchor = Y.createRelativePositionFromTypeIndex(text, index, -1);
  return toBase64(Y.encodeRelativePosition(anchor));
}
export function resolveAnchor(text: Y.Text, caret: string) {
  try {
    const anchor = Y.decodeRelativePosition(fromBase64(caret));
    const pos = Y.createAbsolutePositionFromRelativePosition(anchor, text.doc!);
    if (pos?.type === text) return pos.index;
  } catch {
    // Ignore cursors that do not refer to this board.
  }
}
export type Peer = { slot: number; cursor?: BoardPointer };
export type BoardEvent =
  | { type: "history"; documents: TripSnapshot[] }
  | { type: "published"; entry: TripSnapshot; own: boolean }
  | { type: "presence"; self: number; peers: Peer[] }
  | { type: "error"; message: string };

// Initialize only at the server. Independently seeding each replica would duplicate text.
export function createTripDraft(previous?: Uint8Array) {
  const doc = new Y.Doc();
  if (previous) Y.applyUpdate(doc, previous);
  else
    doc.transact(() => {
      for (const field of tripFields)
        doc.getText(field.key).insert(0, field.value);
    });
  return doc;
}

export function snapshot(doc: Y.Doc, version: number): TripSnapshot {
  const values = Object.fromEntries(
    tripFields.map(({ key }) => [key, doc.getText(key).toString()]),
  ) as TripSnapshot["values"];
  return { version, createdAt: Date.now(), values };
}

// Apply only the edited range so concurrent edits to the same paragraph survive.
export function editText(field: Y.Text, next: string, origin: unknown) {
  const { index, remove, insert } = simpleDiffString(field.toString(), next);
  field.doc!.transact(() => {
    if (remove) field.delete(index, remove);
    if (insert) field.insert(index, insert);
  }, origin);
}

function packet(write: (encoder: encoding.Encoder) => void) {
  const encoder = encoding.createEncoder();
  write(encoder);
  return encoding.toUint8Array(encoder);
}
export const askForChanges = (doc: Y.Doc) =>
  packet((out) => sync.writeSyncStep1(out, doc));
export const changes = (update: Uint8Array) =>
  packet((out) => sync.writeUpdate(out, update));
export function receiveChanges(doc: Y.Doc, input: Uint8Array, origin: unknown) {
  const encoder = encoding.createEncoder();
  const kind = sync.readSyncMessage(
    decoding.createDecoder(input),
    encoder,
    doc,
    origin,
    (e) => {
      throw e;
    },
  );
  return {
    synced: kind === sync.messageYjsSyncStep2,
    reply: encoding.length(encoder)
      ? encoding.toUint8Array(encoder)
      : undefined,
  };
}
