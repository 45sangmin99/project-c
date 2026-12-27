import { z } from 'zod';

export const attachmentSchema = z.object({
  key: z.string(),
  name: z.string(),
});

export type Attachment = z.infer<typeof attachmentSchema>;

const STORE = 'files';

// 원본 바이트는 IndexedDB에 저장한다. 초안과 제출 기록에는 참조만 남긴다.
function openFiles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('project-c:attachments', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeFiles(
  change: (store: IDBObjectStore) => void,
): Promise<void> {
  const db = await openFiles();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      change(tx.objectStore(STORE));
    });
  } finally {
    db.close();
  }
}

export async function attachFiles(
  files: readonly File[],
): Promise<Attachment[]> {
  const entries = files.map(({ name }) => ({ name, key: crypto.randomUUID() }));
  await writeFiles((store) => {
    entries.forEach((entry, index) => store.add(files[index], entry.key));
  });
  return entries;
}

export async function discardAttachments(
  entries: readonly Attachment[],
): Promise<void> {
  if (!entries.length) return;
  await writeFiles((store) => {
    for (const entry of entries) store.delete(entry.key);
  });
}

export async function downloadAttachment(entry: Attachment): Promise<void> {
  const db = await openFiles();
  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      const read = db.transaction(STORE).objectStore(STORE).get(entry.key);
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        const file: unknown = read.result;
        if (file instanceof Blob) resolve(file);
        else reject(new Error('첨부 파일을 찾을 수 없습니다.'));
      };
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = entry.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } finally {
    db.close();
  }
}
