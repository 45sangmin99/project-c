import {
  endProctoringSessionSchema,
  faceCountsSchema,
  headYawsSchema,
  proctoringEventSchema,
  reserveSegmentSchema,
} from '@project-c/contracts';
import { z } from 'zod';

// 아직 보내지 못한 영상과 사건을 IndexedDB에 둔다. 새로고침하거나 브라우저를 껐다 켜도 남는다.

const DATABASE_NAME = 'project-c-proctoring';
const SEGMENTS = 'segments';
const ENDINGS = 'endings';
const EVENTS = 'events';

const storedSegmentSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  segment: reserveSegmentSchema.extend({
    /** 웹캠에서 확인한 것. 확인하지 못했거나 다른 영상이면 null이다. 이 값 없이 저장한 조각도 보낸다. */
    faceCounts: faceCountsSchema.nullable().default(null),
    faceSimilarity: z.number().nullable().default(null),
    headYaws: headYawsSchema.nullable().default(null),
  }),
  video: z.instanceof(Blob),
});
export type StoredSegment = z.infer<typeof storedSegmentSchema>;

const storedEndingSchema = endProctoringSessionSchema.extend({
  sessionId: z.uuid(),
});
export type StoredEnding = z.infer<typeof storedEndingSchema>;

const storedEventSchema = z.object({
  /** 사건의 ID. 돌아온 시각을 적으면 앞서 적은 것을 바꾼다. */
  id: z.uuid(),
  sessionId: z.uuid(),
  event: proctoringEventSchema,
});
export type StoredEvent = z.infer<typeof storedEventSchema>;

let opening: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore(SEGMENTS, { keyPath: 'id' });
        request.result.createObjectStore(ENDINGS, { keyPath: 'sessionId' });
      }
      request.result.createObjectStore(EVENTS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

/** 디스크에 다 적은 다음에 끝난다. */
async function write(
  storeName: string,
  change: (store: IDBObjectStore) => void,
): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    change(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

async function readAll(storeName: string): Promise<unknown[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database
      .transaction(storeName)
      .objectStore(storeName)
      .getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readSegments(): Promise<StoredSegment[]> {
  return pickValid(storedSegmentSchema, await readAll(SEGMENTS));
}

export async function readEndings(): Promise<StoredEnding[]> {
  return pickValid(storedEndingSchema, await readAll(ENDINGS));
}

export async function readEvents(): Promise<StoredEvent[]> {
  return pickValid(storedEventSchema, await readAll(EVENTS));
}

/** 읽을 수 없는 것이 하나 있어도 나머지는 보낸다. */
function pickValid<T>(schema: z.ZodType<T>, values: unknown[]): T[] {
  return values.flatMap((value) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      reportError(result.error);
      return [];
    }
    return [result.data];
  });
}

export function saveSegment(segment: StoredSegment): Promise<void> {
  return write(SEGMENTS, (store) => store.put(segment));
}

export function removeSegment(id: string): Promise<void> {
  return write(SEGMENTS, (store) => store.delete(id));
}

export function saveEnding(ending: StoredEnding): Promise<void> {
  return write(ENDINGS, (store) => store.put(ending));
}

export function removeEnding(sessionId: string): Promise<void> {
  return write(ENDINGS, (store) => store.delete(sessionId));
}

export function saveEvent(event: StoredEvent): Promise<void> {
  return write(EVENTS, (store) => store.put(event));
}

export function removeEvent(id: string): Promise<void> {
  return write(EVENTS, (store) => store.delete(id));
}
