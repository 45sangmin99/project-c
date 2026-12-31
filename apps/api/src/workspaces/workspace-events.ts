import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  workspaceBatch,
  type WorkspaceBatch,
  type WorkspaceChatLine,
} from '@project-c/contracts';
import { workspaceBatches as b, workspaces as w } from '@project-c/database';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  type Attempt,
  fail,
  hash,
  required,
  isBrowserAssessment,
  isWorking,
} from './workspace-policy.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore, type Transaction } from './workspace-store.js';

interface Ack {
  batchNumber: number;
  acceptedThrough: number;
  missing: [number, number][];
}
interface BatchRange {
  firstSequence: number;
  lastSequence: number;
}
function ranges(rows: BatchRange[], high: number): Omit<Ack, 'batchNumber'> {
  const missing: [number, number][] = [];
  let last = 0;
  for (const row of rows) {
    if (row.firstSequence <= last)
      fail('OVERLAP', '이미 수신한 순번과 겹칩니다.');
    if (row.firstSequence > last + 1)
      missing.push([last + 1, row.firstSequence - 1]);
    last = row.lastSequence;
  }
  if (high > last) missing.push([last + 1, high]);
  return {
    acceptedThrough: missing.length ? missing[0][0] - 1 : last,
    missing,
  };
}
function replay(row: typeof b.$inferSelect, digest: string): Ack {
  if (row.digest !== digest)
    fail('BATCH_CONFLICT', '같은 묶음 번호에 다른 기록이 있습니다.');
  return {
    batchNumber: row.batchNumber,
    acceptedThrough: row.acceptedThrough,
    missing: row.missing,
  };
}
const selectRange = {
  firstSequence: b.firstSequence,
  lastSequence: b.lastSequence,
};

@Injectable()
export class WorkspaceEvents {
  constructor(
    private readonly store: WorkspaceStore,
    private readonly storage: WorkspaceStorage,
  ) {}

  async receive(a: Attempt, batch: WorkspaceBatch): Promise<Ack> {
    if (!a.taskId || a.id !== batch.attemptId)
      fail('FORBIDDEN', '응시가 일치하지 않습니다.', 403);
    return this.persist(a, batch, 'collector');
  }

  // 직접 응시는 서버가 검증한 문답으로만 묶음을 만든다. 외부에서 순번·기록을 지정할 수 없다.
  async recordBrowserTurn(
    a: Attempt,
    turn: { question: string; answer: string; askedAt: Date },
  ): Promise<void> {
    if (
      !isBrowserAssessment(a) ||
      !isWorking(a) ||
      !a.deadlineAt ||
      !a.startedAt ||
      a.endedAt
    ) {
      fail('FORBIDDEN', '진행 중인 웹 평가가 아닙니다.', 403);
    }
    const sequence = a.lastSequence + 1;
    const requestId = randomUUID();
    const batch = workspaceBatch.parse({
      attemptId: a.id,
      batchNumber: a.lastBatch + 1,
      events: [
        {
          sequence,
          timestamp: turn.askedAt.toISOString(),
          type: 'chat.send',
          source: 'web',
          actor: 'USER',
          parentSequence: null,
          content: { requestId, text: turn.question },
        },
        {
          sequence: sequence + 1,
          timestamp: new Date().toISOString(),
          type: 'chat.answer',
          source: 'web',
          actor: 'AI',
          parentSequence: sequence,
          content: { requestId, text: turn.answer },
        },
      ],
    });
    await this.persist(a, batch, 'browser');
  }

  private async persist(
    a: Attempt,
    batch: WorkspaceBatch,
    origin: 'collector' | 'browser',
  ): Promise<Ack> {
    const digest = hash(JSON.stringify(batch));
    const same = and(
      eq(b.attemptId, a.id),
      eq(b.batchNumber, batch.batchNumber),
    );
    const [old] = await this.store.db.select().from(b).where(same);
    if (old) return replay(old, digest);
    // 같은 번호로 동시에 서로 다른 요청이 들어와도 기존 객체를 덮어쓰지 않는다.
    const objectKey = await this.storage.writeBatch(batch, digest);
    return this.store.db.transaction(async (tx) => {
      const [saved] = await tx
        .select({ last: w.lastSequence })
        .from(w)
        .where(
          and(
            eq(w.id, a.id),
            eq(w.generation, a.generation),
            origin === 'browser'
              ? and(
                  eq(w.userId, a.userId),
                  eq(w.provider, 'assessment'),
                  isNull(w.taskId),
                  eq(w.state, 'RUNNING'),
                  isNull(w.pausedAt),
                  sql`${w.deadlineAt} > clock_timestamp()`,
                )
              : eq(w.taskId, required(a.taskId)),
            isNull(w.endedAt),
          ),
        )
        .for('update');
      if (!saved) fail('STALE', '회수된 태스크입니다.', 403);
      const [existing] = await tx.select().from(b).where(same);
      if (existing) return replay(existing, digest);
      const range = {
        firstSequence: batch.events[0].sequence,
        lastSequence: required(batch.events.at(-1)).sequence,
      };
      const ack = await this.append(tx, a.id, range, saved.last);
      await tx.insert(b).values({
        attemptId: a.id,
        batchNumber: batch.batchNumber,
        objectKey,
        digest,
        ...range,
        ...ack,
      });
      await tx
        .update(w)
        .set({
          lastSequence: sql`greatest(${w.lastSequence},${range.lastSequence})`,
          lastBatch: sql`greatest(${w.lastBatch},${batch.batchNumber})`,
        })
        .where(eq(w.id, a.id));
      return { batchNumber: batch.batchNumber, ...ack };
    });
  }
  private async append(
    tx: Transaction,
    id: string,
    next: BatchRange,
    high: number,
  ): Promise<Omit<Ack, 'batchNumber'>> {
    const prior = await tx
      .select(selectRange)
      .from(b)
      .where(eq(b.attemptId, id))
      .orderBy(asc(b.firstSequence));
    return ranges(
      [...prior, next].sort((x, y) => x.firstSequence - y.firstSequence),
      high,
    );
  }
  async history(a: Attempt, batches = 40): Promise<WorkspaceChatLine[]> {
    return (await this.conversation(a, true, batches)).lines.slice(-100);
  }
  async conversation(a: Attempt, recent = false, batches = 40) {
    const limit = recent ? batches : 200;
    const rows = await this.store.db
      .select({ key: b.objectKey })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(desc(b.firstSequence))
      .limit(limit + 1);
    const lines: WorkspaceChatLine[] = [];
    let partial = rows.length > limit;
    const selected = rows.slice(0, limit).reverse();
    let length = 0;
    for (let i = 0; i < selected.length; i += 8) {
      const records = await Promise.all(
        selected
          .slice(i, i + 8)
          .map((row) => this.storage.readBatch(row.key, a)),
      );
      for (const batch of records) {
        for (const event of batch.events) {
          const { text, requestId } = event.content;
          if (typeof text !== 'string') {
            if (event.type === 'chat.send' || event.type === 'chat.answer')
              partial = true;
            continue;
          }
          const role =
            event.type === 'chat.send'
              ? 'user'
              : event.type === 'chat.answer'
                ? 'agent'
                : event.type === 'staff.send'
                  ? 'me'
                  : event.type === 'staff.message'
                    ? 'staff'
                    : null;
          if (role && !recent && (length += text.length) > 2000000)
            return { lines, partial: true };
          if (role)
            lines.push({
              role,
              text,
              requestId: typeof requestId === 'string' ? requestId : undefined,
            });
        }
      }
    }
    return { lines, partial };
  }
  async gaps(a: Attempt): Promise<[number, number][]> {
    const rows = await this.store.db
      .select(selectRange)
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(asc(b.firstSequence));
    return ranges(rows, a.lastSequence).missing;
  }
  /** 내부 인계용이다. 브라우저 응답이나 채점 호출에 포함하지 않는다. */
  async handoff(a: Attempt) {
    if (a.state !== 'SUBMITTED') fail('PENDING', '제출이 끝나지 않았습니다.');
    const rows = await this.store.db
      .select({ ...selectRange, key: b.objectKey })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(asc(b.firstSequence));
    return {
      attemptId: a.id,
      provider: a.provider,
      model: a.model,
      submissionRef: a.submissionRef,
      logRefs: rows.map((row) => row.key),
      missingRanges: ranges(rows, a.lastSequence).missing,
      logsIncomplete: a.logsIncomplete,
    };
  }
}
