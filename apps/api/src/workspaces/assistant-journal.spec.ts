import type { workspaceRequests } from '@project-c/database';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { assistantJournal, assistantStatus } from './assistant-journal.js';
import type { Attempt } from './workspace-policy.js';
import type { Transaction, WorkspaceStore } from './workspace-store.js';

type Receipt = typeof workspaceRequests.$inferSelect;
function fixture() {
  const rows = new Map<string, Receipt>();
  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () =>
              [...rows.keys()]
                .sort()
                .slice(-1)
                .map((key) => rows.get(key)),
          }),
        }),
      }),
    }),
    insert: () => ({
      values: (row: Receipt) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            if (rows.has(row.key)) {
              return [];
            }
            rows.set(row.key, row);
            return [{ key: row.key }];
          },
        }),
      }),
    }),
  };
  const store = { db } as unknown as WorkspaceStore;
  const a = {
    id: 'test',
    userId: 'owner',
    problemVersionId: 'version',
  } as Attempt;
  return {
    journal: () => assistantJournal(store, a),
    tx: db as unknown as Transaction,
    rows,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(100_000);
});
afterEach(() => {
  vi.useRealTimers();
});

test('동시에 요청한 두 서버 중 한 곳만 질문을 예약하고 실패하면 즉시 재시도한다', async () => {
  const { journal, tx } = fixture();
  const requests = await Promise.allSettled([
    journal().reserve(0, []),
    journal().reserve(1, []),
  ]);
  expect(requests.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const winner = requests.find((r) => r.status === 'fulfilled');
  if (winner?.status !== 'fulfilled') {
    throw new Error('예약이 없습니다.');
  }
  expect(assistantStatus(await journal().last())).toMatchObject({
    remaining: 10,
    pending: true,
  });
  await expect(journal().reserve(0, [])).rejects.toMatchObject({ status: 429 });
  await winner.value.cancel();
  const retry = await journal().reserve(1, ['brief.pdf', 'brief.pdf']);
  await expect(winner.value.commit(tx, 1)).rejects.toMatchObject({
    status: 409,
  });
  await retry.commit(tx, 2);
  await retry.cancel();
  expect((await journal().last()).turns).toEqual([
    { index: 1, files: ['brief.pdf'], batch: 2, at: 100_000 },
  ]);
});

test('응답이 저장된 질문만 전 문항 합산 10회로 제한하고 전송 시점부터 30초를 센다', async () => {
  const { journal, tx } = fixture();
  for (let i = 0; i < 10; i++) {
    const turn = await journal().reserve(i % 2, []);
    expect(turn.prior.turns).toHaveLength(i);
    vi.advanceTimersByTime(1_000);
    await turn.commit(tx, i + 1);
    expect(turn.status()).toEqual({
      limit: 10,
      remaining: 9 - i,
      pending: false,
      cooldownMs: i < 9 ? 29_000 : 0,
    });
    vi.advanceTimersByTime(28_999);
    if (i < 9) {
      await expect(journal().reserve(0, [])).rejects.toMatchObject({
        response: { code: 'ASSISTANT_COOLDOWN' },
      });
    }
    vi.advanceTimersByTime(1);
  }
  await expect(journal().reserve(1, [])).rejects.toMatchObject({
    response: { code: 'ASSISTANT_LIMIT' },
  });
  expect((await journal().last()).turns).toHaveLength(10);
});

test('중단된 서버의 만료 예약은 한 번만 회수하고 늦은 답변은 거절한다', async () => {
  const { journal, tx } = fixture();
  const interrupted = await journal().reserve(0, []);
  vi.advanceTimersByTime(60_000);
  expect(assistantStatus(await journal().last()).pending).toBe(false);
  const current = await journal().reserve(0, []);
  await expect(interrupted.commit(tx, 1)).rejects.toMatchObject({
    status: 409,
  });
  await interrupted.cancel();
  expect(assistantStatus(await journal().last()).pending).toBe(true);
  await current.commit(tx, 2);
  expect(assistantStatus(await journal().last()).remaining).toBe(9);
});

test('배치 저장 트랜잭션이 실패하면 사용 횟수를 유지한다', async () => {
  const { journal } = fixture();
  const turn = await journal().reserve(0, []);
  const tx = {
    insert: () => {
      throw new Error('rollback');
    },
  } as unknown as Transaction;
  await expect(turn.commit(tx, 1)).rejects.toThrow('rollback');
  await turn.cancel();
  expect(assistantStatus(await journal().last())).toEqual({
    limit: 10,
    remaining: 10,
    cooldownMs: 0,
    pending: false,
  });
});

test('회원 식별자가 없는 응시는 질문 사용 기록을 열지 않는다', () => {
  const attempt = { userId: null } as unknown as Attempt;
  expect(() => assistantJournal({} as WorkspaceStore, attempt)).toThrow();
});
