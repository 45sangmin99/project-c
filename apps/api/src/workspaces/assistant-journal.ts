import { workspaceRequests as receipts } from '@project-c/database';
import { and, desc, eq, like } from 'drizzle-orm';
import { z } from 'zod';
import { type Attempt, fail, hash } from './workspace-policy.js';
import type { Transaction, WorkspaceStore } from './workspace-store.js';

const LIMIT = 10;
const COOLDOWN_MS = 30_000;
const LEASE_MS = 60_000;
const assistantState = z.object({
  round: z.int().nonnegative(),
  pendingAt: z.int().nullable(),
  turns: z
    .array(
      z.object({
        index: z.int().nonnegative(),
        files: z.array(z.string()),
        batch: z.int().positive(),
        at: z.int(),
      }),
    )
    .max(LIMIT),
});
export type AssistantState = z.infer<typeof assistantState>;
type Status = {
  limit: number;
  remaining: number;
  cooldownMs: number;
  pending: boolean;
};
export type AssistantReservation = {
  prior: AssistantState;
  askedAt: Date;
  commit: (tx: Transaction, batchNumber: number) => Promise<void>;
  cancel: () => Promise<void>;
  status: () => Status;
};

export function assistantStatus(state: AssistantState): Status {
  const now = Date.now();
  const last = state.turns.at(-1);
  const remaining = LIMIT - state.turns.length;
  return {
    limit: LIMIT,
    remaining,
    cooldownMs:
      last && remaining ? Math.max(0, last.at + COOLDOWN_MS - now) : 0,
    pending: state.pendingAt !== null && now < state.pendingAt + LEASE_MS,
  };
}

function busy(): never {
  fail('BUSY', '이미 답변을 준비하고 있어요. 잠시만 기다려 주세요.', 429);
}

// 같은 응시의 모든 탭과 API 서버가 공유한다. 대화 원문은 기존 행동 기록에만 둔다.
export function assistantJournal(
  store: WorkspaceStore,
  a: Attempt,
): {
  last: () => Promise<AssistantState>;
  reserve: (index: number, files: string[]) => Promise<AssistantReservation>;
} {
  const userId =
    a.userId ??
    fail('FORBIDDEN', '본인의 회원 응시에서만 질문할 수 있어요.', 403);
  const prefix = 'sphinx-assist/v1/' + a.id + '/';
  const digest = hash(JSON.stringify([prefix, a.problemVersionId]));
  const db = store.db;

  async function last(): Promise<AssistantState> {
    const [row] = await db
      .select({ result: receipts.result, digest: receipts.digest })
      .from(receipts)
      .where(
        and(
          eq(receipts.userId, userId),
          eq(receipts.attemptId, a.id),
          like(receipts.key, prefix + '%'),
        ),
      )
      .orderBy(desc(receipts.key))
      .limit(1);
    if (!row) {
      return { round: 0, pendingAt: null, turns: [] };
    }
    const saved = assistantState.safeParse(row.result);
    if (row.digest !== digest || !saved.success) {
      fail('UNAVAILABLE', 'AI 어시스트 사용 기록을 확인할 수 없어요.', 503);
    }
    return saved.data;
  }

  // 회차별 시작과 종료를 한 번씩만 삽입한다. 만료 회수와 늦게 온 답변도 같은 종료 키로 경합한다.
  async function write(
    client: Transaction | WorkspaceStore['db'],
    state: AssistantState,
  ) {
    const open = state.pendingAt !== null;
    const key =
      prefix + String(state.round).padStart(10, '0') + (open ? '/0' : '/1');
    const result = {
      attemptId: a.id,
      state: open ? 'pending' : 'closed',
      ...state,
    };
    const rows = await client
      .insert(receipts)
      .values({ userId, attemptId: a.id, key, digest, result })
      .onConflictDoNothing()
      .returning({ key: receipts.key });
    return rows.length === 1;
  }

  async function reserve(
    index: number,
    files: string[],
  ): Promise<AssistantReservation> {
    const saved = await last();
    const { remaining, cooldownMs, pending } = assistantStatus(saved);
    if (!remaining) {
      fail('ASSISTANT_LIMIT', '이번 시험의 질문 10회를 모두 사용했어요.', 429);
    }
    if (pending) {
      busy();
    }
    if (cooldownMs > 0) {
      fail(
        'ASSISTANT_COOLDOWN',
        Math.ceil(cooldownMs / 1000) + '초 후에 다시 질문해 주세요.',
        429,
      );
    }
    const prior = { ...saved, pendingAt: null };
    if (saved.pendingAt !== null && !(await write(db, prior))) {
      busy();
    }
    const at = Date.now();
    const closed = { ...prior, round: prior.round + 1 };
    let current: AssistantState = { ...closed, pendingAt: at };
    if (!(await write(db, current))) {
      busy();
    }
    return {
      prior,
      askedAt: new Date(at),
      status: () => assistantStatus(current),
      async commit(tx, batchNumber) {
        // 응답 배치 저장과 차감은 반드시 같은 트랜잭션에서 확정한다.
        const turn = {
          index,
          files: [...new Set(files)],
          batch: batchNumber,
          at,
        };
        const next = { ...closed, turns: [...prior.turns, turn] };
        if (Date.now() >= at + LEASE_MS || !(await write(tx, next))) {
          fail('CHANGED', '질문 대기 시간이 지났어요. 다시 질문해 주세요.');
        }
        current = next;
      },
      async cancel() {
        if (await write(db, closed)) {
          current = closed;
        }
      },
    };
  }

  return { last, reserve };
}
