import type { BrowserAssistantStatus } from '@project-c/contracts';
import type { AssistantState } from './assistant-journal.js';
import { z } from 'zod';
import type { RaonUsage } from '@project-c/contracts/raon';
import {
  enabled,
  type Draft,
  browserBatch,
  capabilities,
  projectBatch,
  providerFor,
} from './workspace-evidence.js';
import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  type WorkspaceBatch,
  type BrowserActions,
  type WorkspaceActivity,
  type WorkspaceChatLine,
} from '@project-c/contracts';
import { workspaceBatches as b, workspaces as w } from '@project-c/database';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
} from 'drizzle-orm';
import {
  type Attempt,
  fail,
  hash,
  required,
  isBrowserAssessment,
  isWorking,
} from './workspace-policy.js';
import { WorkspaceStorage, submitted, prefix } from './workspace-storage.js';
import {
  WorkspaceStore,
  type Transaction,
  ownedBy,
  ownerOf,
} from './workspace-store.js';

const conflictRanges = z.array(
  z.tuple([z.int().positive(), z.int().positive()]),
);
const actionReceipt = z.object({
  digest: z.string(),
  batchNumber: z.int(),
  batchDigest: z.string(),
});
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
const selectRange = {
  firstSequence: b.firstSequence,
  lastSequence: b.lastSequence,
};

type Sessions = Map<
  string,
  { title: string | null; lines: WorkspaceChatLine[] }
>;
export interface ResumableChat {
  readonly lines: readonly WorkspaceChatLine[];
  readonly sessions: readonly {
    readonly id: string;
    readonly title: string | null;
    readonly lines: readonly WorkspaceChatLine[];
  }[];
}

const isStaffLine = ({ role }: WorkspaceChatLine): boolean =>
  role === 'staff' || role === 'me';

/** AI와의 대화만 최근 것으로 줄인다. 담당자와 나눈 말은 확인한 내용이 몇 번째 말인지로 가리키므로 줄이지 않는다. */
function keepRecent(
  lines: readonly WorkspaceChatLine[],
): readonly WorkspaceChatLine[] {
  return lines.filter(
    (line, index) => isStaffLine(line) || index >= lines.length - 100,
  );
}

/** 개인 계정으로 쓴 AI의 대화는 제출한 뒤에 다시 읽지 않는다. */
function hasPrivateChat(a: Attempt): boolean {
  return (
    a.state === 'SUBMITTED' &&
    ['antigravity', 'codex', 'claude'].includes(a.provider ?? '')
  );
}

/** 세션을 나누고 지우고 되돌린 기록을 읽어, 응시자가 마지막에 보던 대화로 맞춘다. */
function changeSession(
  event: WorkspaceBatch['events'][number],
  main: WorkspaceChatLine[],
  sessions: Sessions,
): void {
  const { sessionId, title, requestId, forkOf, fork } = event.content;
  const id = typeof sessionId === 'string' ? sessionId : null;
  const session = id ? sessions.get(id) : undefined;
  if (event.type === 'session.create' && id) {
    const source =
      typeof forkOf === 'string' ? (sessions.get(forkOf)?.lines ?? []) : main;
    const last = source.findLastIndex((line) => line.requestId === requestId);
    sessions.set(id, {
      title: typeof title === 'string' ? title : null,
      lines: fork === true ? source.slice(0, last + 1) : [],
    });
  } else if (event.type === 'session.update' && session) {
    session.title = typeof title === 'string' ? title : session.title;
  } else if (event.type === 'session.remove' && id) {
    sessions.delete(id);
  } else if (event.type === 'session.undo') {
    const lines = sessions.get(event.agentId ?? '')?.lines ?? main;
    const first = lines.findIndex(
      (line) => line.role === 'user' && line.requestId === requestId,
    );
    if (first >= 0) {
      // 담당자와 나눈 말은 되돌리지 않는다.
      const kept = lines.slice(first).filter(isStaffLine);
      lines.splice(first, lines.length, ...kept);
    }
  }
}

@Injectable()
export class WorkspaceEvents {
  constructor(
    private readonly store: WorkspaceStore,
    private readonly storage: WorkspaceStorage,
  ) {}

  private readonly logger = new Logger(WorkspaceEvents.name);

  async receive(a: Attempt, batch: WorkspaceBatch): Promise<Ack> {
    if (
      !a.taskId ||
      a.id !== batch.attemptId ||
      !a.startedAt ||
      a.endedAt ||
      !['RUNNING', 'SAVING', 'SUBMITTING'].includes(a.state)
    )
      fail('FORBIDDEN', '진행 중인 응시가 아닙니다.', 403);
    const projected = projectBatch(a, batch);
    const receipt = await this.store.db.transaction(async (tx) => {
      const live = await this.lock(tx, a, false);
      return this.persist(tx, live, projected);
    });
    if (!receipt)
      fail('BATCH_CONFLICT', '이미 받은 순번에 다른 기록이 있습니다.');
    return receipt;
  }

  // API 복제본이 여러 개여도 웹 조작, 저장, AI 응답이 같은 순번을 차지하지 않는다.
  private async lock(
    tx: Transaction,
    a: Attempt,
    browser: boolean,
  ): Promise<Attempt> {
    const [live] = await tx
      .select()
      .from(w)
      .where(
        and(
          eq(w.id, a.id),
          ownedBy(ownerOf(a)),
          isNull(w.trialRevokedAt),
          eq(w.generation, a.generation),
          isNotNull(w.startedAt),
          isNull(w.endedAt),
          browser
            ? and(
                eq(w.provider, 'assessment'),
                isNull(w.taskId),
                eq(w.state, 'RUNNING'),
                isNull(w.pausedAt),
                sql`${w.deadlineAt} > clock_timestamp()`,
              )
            : and(
                eq(w.taskId, required(a.taskId)),
                inArray(w.state, ['RUNNING', 'SAVING', 'SUBMITTING']),
              ),
        ),
      )
      .for('update');
    if (!live)
      fail('STALE', '응시가 종료되거나 실행 환경이 변경됐습니다.', 403);
    return live;
  }

  private async browser(
    a: Attempt,
    drafts: Draft[],
    receipt?: BrowserActions,
    settle?: (tx: Transaction, batchNumber: number) => Promise<void>,
  ): Promise<void> {
    if (
      !isBrowserAssessment(a) ||
      !isWorking(a) ||
      !a.deadlineAt ||
      !a.startedAt ||
      a.endedAt
    )
      fail('FORBIDDEN', '진행 중인 웹 평가가 아닙니다.', 403);
    await this.store.db.transaction(async (tx) => {
      const live = await this.lock(tx, a, true);
      const batch = browserBatch(live, drafts);
      if (receipt) {
        const key = prefix(a.id) + 'logs/receipts/' + receipt.id + '.json';
        const digest = hash(JSON.stringify(receipt.actions));
        const data = Buffer.from(
          JSON.stringify({
            digest,
            batchNumber: batch.batchNumber,
            batchDigest: hash(JSON.stringify(batch)),
          }),
        );
        const prior = await this.storage.reserveActions(key, data);
        if (prior) {
          const existing = actionReceipt.parse(JSON.parse(prior.toString()));
          if (existing.digest !== digest)
            fail('KEY_CONFLICT', '같은 요청에 다른 조작이 있습니다.');
          const [saved] = await tx
            .select({ digest: b.digest })
            .from(b)
            .where(
              and(
                eq(b.attemptId, a.id),
                eq(b.batchNumber, existing.batchNumber),
              ),
            );
          if (saved?.digest === existing.batchDigest) return;
          await this.storage.put(key, data);
        }
      }
      const ack = await this.persist(tx, live, batch);
      if (!ack) fail('BATCH_CONFLICT', '웹 기록의 순번을 확인하지 못했습니다.');
      await settle?.(tx, batch.batchNumber);
    });
  }

  async recordActions(
    userId: string,
    id: string,
    receipt: BrowserActions,
  ): Promise<{ ok: true }> {
    const a = await this.store.owned(userId, id);
    if (
      !enabled(a) ||
      receipt.actions.some((item) => 'path' in item && item.path !== undefined)
    )
      fail('FORBIDDEN', '허용되지 않은 기록입니다.', 403);
    await this.browser(
      a,
      receipt.actions.map((content) => ({
        source: 'web',
        actor: 'USER',
        type: 'web.action',
        content,
      })),
      receipt,
    );
    return { ok: true };
  }
  async hasFailedRequest(a: Attempt, id: string): Promise<boolean> {
    const recent = await this.store.db
      .select({ key: b.objectKey })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(desc(b.firstSequence))
      .limit(8);
    for (const row of recent) {
      const batch = await this.storage.readBatch(row.key, a);
      if (
        batch.events.some((e) => e.type === 'chat.failure' && e.turnId === id)
      )
        return true;
    }
    return false;
  }

  // 성공한 문답 묶음만 복원한다. 파일 내용이나 다른 행동 기록은 AI에 보내지 않는다.
  async assistantHistory(
    a: Attempt,
    turns: AssistantState['turns'],
  ): Promise<BrowserAssistantStatus['history']> {
    if (!turns.length) return [];
    const rows = await this.store.db
      .select({ batch: b.batchNumber, key: b.objectKey })
      .from(b)
      .where(
        and(
          eq(b.attemptId, a.id),
          inArray(
            b.batchNumber,
            turns.map((t) => t.batch),
          ),
        ),
      );
    const keys = new Map(rows.map(({ batch, key }) => [batch, key]));
    return Promise.all(
      turns.map(async ({ batch, files, index }) => {
        const key = keys.get(batch);
        if (!key) fail('UNAVAILABLE', '이전 대화를 찾을 수 없어요.', 503);
        const record = await this.storage.readBatch(key, a);
        const [q, r] = record.events;
        if (
          record.attemptId !== a.id ||
          record.batchNumber !== batch ||
          q?.type !== 'chat.send' ||
          q.actor !== 'USER' ||
          q.source !== 'web' ||
          r?.type !== 'chat.answer' ||
          r.actor !== 'AI' ||
          r.source !== 'web' ||
          typeof q.content.requestId !== 'string' ||
          q.content.requestId !== r.content.requestId ||
          typeof q.content.text !== 'string' ||
          typeof r.content.text !== 'string'
        ) {
          fail('UNAVAILABLE', '이전 대화를 확인할 수 없어요.', 503);
        }
        return {
          question: q.content.text,
          answer: r.content.text,
          index,
          files,
        };
      }),
    );
  }

  async recordBrowserTurn(
    a: Attempt,
    turn: {
      question: string;
      answer: string;
      askedAt: Date;
      requestId?: string;
      usage?: RaonUsage;
      retryOf?: string;
    },
    settle?: (tx: Transaction, batchNumber: number) => Promise<void>,
  ): Promise<void> {
    const requestId = turn.requestId ?? randomUUID();
    const context = {
      source: 'web',
      turnId: requestId,
    } satisfies Partial<Draft>;
    await this.browser(
      a,
      [
        {
          ...context,
          actor: 'USER',
          type: 'chat.send',
          timestamp: turn.askedAt.toISOString(),
          content: {
            requestId,
            text: turn.question,
            ...(turn.retryOf ? { retryOf: turn.retryOf } : {}),
          },
        },
        {
          ...context,
          actor: 'AI',
          type: 'chat.answer',
          parent: 0,
          content: {
            requestId,
            text: turn.answer,
            durationMs: Math.max(0, Date.now() - turn.askedAt.getTime()),
            ...(turn.usage ? { usage: { ...turn.usage } } : {}),
          },
        },
      ],
      undefined,
      settle,
    );
  }
  async recordBrowserFailure(
    a: Attempt,
    requestId: string,
    askedAt: Date,
    reason: 'provider' | 'timeout' | 'disconnected' | 'sensitive' | 'invalid',
  ): Promise<void> {
    if (!enabled(a)) return;
    const context = {
      source: 'web',
      turnId: requestId,
    } satisfies Partial<Draft>;
    await this.browser(a, [
      {
        ...context,
        actor: 'USER',
        type: 'chat.attempt',
        timestamp: askedAt.toISOString(),
        content: { requestId },
      },
      {
        ...context,
        actor: 'UNKNOWN',
        type: reason === 'disconnected' ? 'chat.cancel' : 'chat.failure',
        parent: 0,
        content: {
          requestId,
          reason,
          durationMs: Math.max(0, Date.now() - askedAt.getTime()),
        },
      },
    ]);
  }
  // 답안 포인터 갱신과 같은 트랜잭션에서만 직접 저장으로 남긴다.
  async recordSaves(
    tx: Transaction,
    a: Attempt,
    drafts: Draft[],
  ): Promise<void> {
    const live = await this.lock(tx, a, true);
    if (!enabled(live) || !drafts.length) return;
    const ack = await this.persist(tx, live, browserBatch(live, drafts));
    if (!ack) fail('BATCH_CONFLICT', '답안 저장 순번을 확인하지 못했습니다.');
  }

  private async persist(
    tx: Transaction,
    a: Attempt,
    batch: WorkspaceBatch,
  ): Promise<Ack | null> {
    const digest = hash(JSON.stringify(batch));
    const range = {
      firstSequence: batch.events[0].sequence,
      lastSequence: required(batch.events.at(-1)).sequence,
    };
    const prior = await tx
      .select({ ...selectRange, batchNumber: b.batchNumber, digest: b.digest })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(asc(b.firstSequence));
    const existing = prior.find(
      (row) =>
        row.batchNumber === batch.batchNumber ||
        (row.firstSequence <= range.lastSequence &&
          row.lastSequence >= range.firstSequence),
    );
    if (existing) {
      // 재묶음도 원래 번호로 해시를 대조한다. 충돌한 본문은 보관하지 않는다.
      if (
        existing.firstSequence === range.firstSequence &&
        existing.lastSequence === range.lastSequence &&
        existing.digest ===
          hash(JSON.stringify({ ...batch, batchNumber: existing.batchNumber }))
      )
        return {
          batchNumber: batch.batchNumber,
          ...ranges(prior, a.lastSequence),
        };
      if (enabled(a)) {
        const lo = range.firstSequence,
          hi = range.lastSequence;
        const ranges = await this.conflicts(a);
        if (!ranges.some(([x, y]) => x === lo && y === hi)) {
          ranges.push([lo, hi]);
          await this.storage.put(
            prefix(a.id) + 'logs/conflicts.json',
            Buffer.from(JSON.stringify(ranges)),
          );
        }
        await tx.update(w).set({ logsIncomplete: true }).where(eq(w.id, a.id));
      }
      return null;
    }
    const ack = ranges(
      [...prior, range].sort((x, y) => x.firstSequence - y.firstSequence),
      a.lastSequence,
    );
    const objectKey = await this.storage.writeBatch(batch, digest);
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
        lastSequence: Math.max(a.lastSequence, range.lastSequence),
        lastBatch: Math.max(a.lastBatch, batch.batchNumber),
      })
      .where(eq(w.id, a.id));
    return { batchNumber: batch.batchNumber, ...ack };
  }

  private async conflicts(a: Attempt): Promise<[number, number][]> {
    if (!a.logsIncomplete) return [];
    if (a.state === 'SUBMITTED') {
      const bytes = await this.storage.get(
        submitted(a) + 'activity-index.json',
        a,
      );
      return z
        .object({ conflicts: conflictRanges })
        .parse(JSON.parse(bytes.toString())).conflicts;
    }
    const bytes = await this.storage.get(
      prefix(a.id) + 'logs/conflicts.json',
      a,
    );
    return conflictRanges.parse(JSON.parse(bytes.toString()));
  }

  async writeIndex(a: Attempt, unconfirmed = false): Promise<void> {
    if (!enabled(a)) return;
    const ref = required(a.submissionRef);
    const manifest = await this.storage.manifest(ref, a);
    const rows = await this.store.db
      .select({
        ...selectRange,
        batchNumber: b.batchNumber,
        digest: b.digest,
        key: b.objectKey,
      })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(asc(b.firstSequence));
    const missing = ranges(rows, a.lastSequence).missing;
    const conflicts = await this.conflicts(a);
    const index = {
      schemaVersion: 2,
      attemptId: a.id,
      submissionId: a.submissionId,
      problemId: a.problemId,
      problemVersionId: a.problemVersionId,
      consentVersion: a.consentVersion,
      provider: providerFor(a),
      model: a.model,
      generation: a.generation,
      startedAt: a.startedAt,
      endedAt: a.endedAt,
      fallbackAt: a.fallbackAt,
      manifest: ref,
      manifestSha256: hash(JSON.stringify(manifest)),
      files: manifest.files,
      batchHash: 'sha256(uncompressed-json)',
      batches: rows,
      missing,
      conflicts,
      logsIncomplete:
        a.logsIncomplete ||
        unconfirmed ||
        !!missing.length ||
        !!conflicts.length,
      supported: capabilities(a),
      usage: 'provider-reported-only',
    };
    await this.storage.put(
      submitted(a) + 'activity-index.json',
      Buffer.from(JSON.stringify(index)),
    );
  }

  async activity(a: Attempt, after: number): Promise<WorkspaceActivity> {
    if (
      !enabled(a) ||
      a.state !== 'SUBMITTED' ||
      !a.submissionRef ||
      !a.endedAt
    )
      fail('PENDING', '제출한 새 기록만 열 수 있습니다.', 403);
    this.logger.log({ access: 'owner-activity', attemptId: a.id });
    const rows = await this.store.db
      .select({ ...selectRange, key: b.objectKey })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(asc(b.firstSequence));
    const events: WorkspaceActivity['events'] = [];
    let bytes = 0;
    const selected = rows
      .filter((row) => row.lastSequence > after)
      .slice(0, 16);
    for (const row of selected) {
      const batch = await this.storage.readBatch(row.key, a);
      for (const e of batch.events) {
        if (e.sequence <= after) continue;
        events.push(e);
        bytes += Buffer.byteLength(JSON.stringify(e));
        if (events.length >= 100 || bytes > 512000) break;
      }
      if (events.length >= 100 || bytes > 512000) break;
    }
    const cursor = events.at(-1)?.sequence ?? after;
    return {
      events,
      next: rows.some((row) => row.lastSequence > cursor) ? cursor : null,
      missing: ranges(rows, a.lastSequence).missing,
      conflicts: await this.conflicts(a),
      incomplete: a.logsIncomplete,
      fallbackAt: a.fallbackAt?.toISOString() ?? null,
      unknown: capabilities(a).unknown,
      files: after
        ? []
        : (await this.storage.manifest(a.submissionRef, a)).files,
    };
  }
  async history(a: Attempt, batches = 40): Promise<WorkspaceChatLine[]> {
    if (hasPrivateChat(a)) return [];
    const { lines } = await this.conversation(a, true, batches);
    return lines.slice(-100);
  }
  /** 새 컨테이너에 돌려줄 대화. 응시자가 나눈 세션은 따로 묶고, 되돌린 요청은 뺀다. */
  async resumable(a: Attempt, batches = 40): Promise<ResumableChat> {
    if (hasPrivateChat(a)) return { lines: [], sessions: [] };
    const sessions: Sessions = new Map();
    const { lines } = await this.conversation(a, true, batches, sessions);
    return {
      lines: keepRecent(lines),
      sessions: [...sessions].map(([id, session]) => ({
        id,
        title: session.title,
        lines: session.lines.slice(-100),
      })),
    };
  }
  async conversation(
    a: Attempt,
    recent = false,
    batches = 40,
    /** 넣으면 세션마다 나눠 담는다. 넣지 않으면 모든 세션의 대화를 시간순으로 함께 돌려준다. */
    sessions?: Sessions,
    changes?: import('./review-changes.js').ChangeCollector,
  ) {
    this.logger.log({
      access: recent ? 'attempt-context' : 'attempt-review',
      attemptId: a.id,
    });
    // 원본 순서는 그대로 두고, 질문 시점에 실제로 보였던 답변만 별도로 추적한다.
    const replay = !recent && a.provider === 'pi';
    const live: Sessions = new Map();
    const main: WorkspaceChatLine[] = [];
    const requests = new Map<string, number>();
    const answered = new WeakMap<WorkspaceChatLine, number>();
    let ordinal = 0;
    // 파일 이벤트가 별도 묶음에 저장되므로 전체 복기에는 묶음 수 제한을 두지 않는다.
    const query = this.store.db
      .select({ key: b.objectKey })
      .from(b)
      .where(eq(b.attemptId, a.id))
      .orderBy(desc(b.firstSequence));
    const rows = recent ? await query.limit(batches + 1) : await query;
    const lines: WorkspaceChatLine[] = [];
    let partial = recent && rows.length > batches;
    const selected = (recent ? rows.slice(0, batches) : rows).reverse();
    let length = 0;
    for (let i = 0; i < selected.length; i += 8) {
      const records = await Promise.all(
        selected
          .slice(i, i + 8)
          .map((row) => this.storage.readBatch(row.key, a)),
      );
      for (const batch of records) {
        for (const event of batch.events) {
          changes?.record(event);
          if (
            (a.provider === 'codex' || a.provider === 'claude') &&
            event.type.startsWith('chat.')
          )
            continue;
          if (replay && event.type.startsWith('session.')) {
            changeSession(event, main, live);
            continue;
          }
          if (sessions && event.type.startsWith('session.')) {
            changeSession(event, lines, sessions);
            continue;
          }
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
          if (replay && (role === 'user' || role === 'agent')) {
            // 기본 세션의 에이전트 UUID는 컨테이너 재시작마다 바뀐다.
            const sessionId =
              event.agentId && live.has(event.agentId) ? event.agentId : 'main';
            const history = live.get(sessionId)?.lines ?? main;
            const line: WorkspaceChatLine = {
              role,
              text,
              sessionId,
              requestId: typeof requestId === 'string' ? requestId : undefined,
            };
            const key = sessionId + ':' + line.requestId;
            if (role === 'user') {
              ordinal++;
              const previous = history.findLast((item) => answered.has(item));
              line.previousTurn = previous ? answered.get(previous) : 0;
              if (line.requestId) requests.set(key, ordinal);
            } else {
              const turn = requests.get(key);
              if (turn) answered.set(line, turn);
              requests.delete(key);
            }
            history.push(line);
            lines.push(line);
            continue;
          }
          if (role)
            (sessions?.get(event.agentId ?? '')?.lines ?? lines).push({
              role,
              text,
              requestId: typeof requestId === 'string' ? requestId : undefined,
              ...(role === 'staff' || role === 'me'
                ? {
                    at: Date.parse(event.timestamp),
                    person:
                      typeof event.content.person === 'string'
                        ? event.content.person
                        : undefined,
                    quote:
                      typeof event.content.quote === 'string'
                        ? event.content.quote
                        : undefined,
                  }
                : {}),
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
      ...(enabled(a) ? { indexRef: submitted(a) + 'activity-index.json' } : {}),
      missingRanges: ranges(rows, a.lastSequence).missing,
      logsIncomplete: a.logsIncomplete,
    };
  }
}
