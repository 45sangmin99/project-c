import { expect, test, vi } from 'vitest';
import { browserAnswers, type WorkspaceManifest } from '@project-c/contracts';
import {
  prepareBrowserAnswers,
  readBrowserAnswers,
  saveBrowserAnswers,
} from './browser-answers.js';
import { type Attempt, hash } from './workspace-policy.js';
import type { WorkspaceStore } from './workspace-store.js';

async function fixture(kind = 'knowledge', csv = false) {
  const a = {
    id: 'id',
    userId: 'me',
    problemVersionId: 'v',
    problemId: 'rastra-a',
    generation: 1,
    taskId: null,
    provider: 'assessment',
    state: 'READY',
    endedAt: null,
    submissionLimit: 50000,
  } as Attempt;
  const objects = new Map<string, Buffer>();
  const lists = new Map<string, WorkspaceManifest>();
  const storage = {
    put: vi.fn(async (key: string, data: Buffer) => {
      objects.set(key, data);
    }),
    get: vi.fn(async (key: string) => objects.get(key)!),
    manifest: vi.fn(async (key: string) => lists.get(key)!),
    checkpoint: async (_: Attempt, list: WorkspaceManifest) => {
      const key = 'manifest/' + hash(JSON.stringify(list));
      lists.set(key, list);
      return key;
    },
  };
  let changed = false;
  const store = {
    owned: vi.fn(async () => ({ ...a })),
    db: {
      execute: async () => ({ rows: [{ kind, csv }] }),
      update: () => ({
        set: (data: Partial<Attempt>) => ({
          where: () => ({
            returning: async () => {
              if (changed) return [];
              Object.assign(a, data);
              return [{ id: a.id }];
            },
          }),
        }),
      }),
    },
  } as unknown as WorkspaceStore;
  a.lastCheckpoint = await prepareBrowserAnswers(storage, a, store);
  a.state = 'RUNNING';
  a.startedAt = new Date();
  a.deadlineAt = new Date(Date.now() + 20000);
  return {
    a,
    storage,
    change: () => {
      changed = true;
    },
    read: () => readBrowserAnswers(store, storage, 'me', 'id'),
    save: (value: unknown) =>
      saveBrowserAnswers(
        store,
        storage,
        'me',
        'id',
        browserAnswers.parse(value),
      ),
  };
}

test.each([
  ['knowledge', false, ['answers.txt']],
  ['application', false, ['report.md']],
  ['professional', false, ['report.md']],
  ['professional', true, ['report.md', 'corrected.csv']],
] as const)(
  '응시 버전별 답안 경로만 저장한다 (%s, csv=%s)',
  async (kind, csv, paths) => {
    const { read, save, a, storage } = await fixture(kind, csv);
    const before = await read();
    expect(before.files.map((f) => f.path)).toEqual(paths);
    const first = a.lastCheckpoint;
    const count = storage.put.mock.calls.length;
    before.files[0].text = kind === 'knowledge' ? '1\n\n3' : '첫 답안';
    const saved = await save(before);
    expect(saved.revision).not.toEqual(before.revision);
    expect(await read()).toEqual(saved);
    expect(a.previousCheckpoint).toBe(first);
    expect(a.lastValid).toBe(a.lastCheckpoint);
    expect(await save(before)).toEqual(saved);
    expect(storage.put.mock.calls.length).toBe(count + 1);
    before.files[0].text = kind === 'knowledge' ? '2\n\n3' : '다른 답안';
    await expect(save(before)).rejects.toMatchObject({
      response: { code: 'ANSWER_CONFLICT' },
    });
  },
);

test('타인 파일 경로, 잘못된 선택 번호, 작업 환경과 마감된 시험을 거절한다', async () => {
  const { read, save, a, storage } = await fixture();
  const before = await read();
  const writes = storage.put.mock.calls.length;
  await expect(
    save({ ...before, files: [{ path: '../answers.txt', text: '1\n2\n3' }] }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    save({ ...before, files: [{ path: 'answers.txt', text: '5\n2\n3' }] }),
  ).rejects.toMatchObject({ status: 400 });
  a.taskId = 'pod';
  await expect(read()).rejects.toMatchObject({ status: 403 });
  a.taskId = null;
  a.deadlineAt = new Date(0);
  await expect(save(before)).rejects.toMatchObject({ status: 403 });
  expect(storage.put.mock.calls.length).toBe(writes);
});
test('저장이 경합하거나 객체의 검증이 실패하면 기존 저장본을 유지한다', async () => {
  const { read, save, storage, change } = await fixture();
  const before = await read();
  change();
  await expect(
    save({ ...before, files: [{ path: 'answers.txt', text: '1\n2\n3' }] }),
  ).rejects.toMatchObject({ response: { code: 'ANSWER_CONFLICT' } });
  expect(await read()).toEqual(before);
  storage.get.mockResolvedValueOnce(Buffer.from('invalid'));
  await expect(read()).rejects.toMatchObject({ status: 503 });
});
