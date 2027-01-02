import { HttpException, Injectable, Logger } from '@nestjs/common';
import type {
  TrialCreate,
  TrialInfo,
  WorkspaceStatus,
} from '@project-c/contracts';
import {
  workspaceGuests as guests,
  workspaceTasks as tasks,
  workspaceTrialLimits as limits,
  workspaces as w,
  problems,
  problemVersions as versions,
} from '@project-c/database';
import {
  and,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { settingsForAttempt } from '../catalog/attempt-version.js';
import { catalogEnabled } from '../catalog/freeze-problem.js';
import { bundledMaterial } from '../catalog/practice-materials.js';
import { trialSettings } from './trial-budget.js';
import { admitTrial } from './workspace-admission.js';
import { restrictModels, WorkspaceConfig } from './workspace-config.js';
import { fail, hash, minute, status } from './workspace-policy.js';
import { WorkspaceStorage } from './workspace-storage.js';
import {
  liveTrial,
  type Transaction,
  WorkspaceStore,
} from './workspace-store.js';

const positive = z.coerce.number().int().positive().max(10000);
const policySchema = z.object({
  WORKSPACE_TRIAL_STORAGE_READY: z.literal('true'),
  GUEST_TRIAL_VERSIONS: z
    .string()
    .transform((value) => value.split(',').map((id) => id.trim()))
    .pipe(z.array(z.uuid()).nonempty()),
  GUEST_TRIAL_MAX_CONCURRENT: positive.default(3),
  GUEST_TRIAL_RETENTION_HOURS: positive.max(168).default(24),
  GUEST_TRIAL_DAILY_LIMIT: positive,
});

function issuance(config: WorkspaceConfig) {
  if (
    process.env.GUEST_TRIAL_ENABLED !== 'true' ||
    !catalogEnabled() ||
    !config.enabled
  )
    return null;
  const parsed = policySchema.safeParse(process.env);
  if (!parsed.success) return null;
  try {
    return { ...parsed.data, ...trialSettings(config) };
  } catch (error) {
    if (error instanceof HttpException || error instanceof z.ZodError)
      return null;
    throw error;
  }
}

type Policy = z.infer<typeof policySchema>;

async function publicVersion(
  tx: Transaction,
  problemId: string,
  policy: Policy,
) {
  const [version] = await tx
    .select({
      id: versions.id,
      problemId: versions.problemId,
      durationSeconds: versions.durationSeconds,
      number: versions.number,
      details: versions.details,
      rights: versions.rights,
    })
    .from(problems)
    .innerJoin(versions, eq(versions.id, problems.currentVersionId))
    .where(
      and(
        eq(problems.id, problemId),
        eq(problems.listed, true),
        eq(versions.problemId, problemId),
        inArray(versions.id, policy.GUEST_TRIAL_VERSIONS),
        eq(versions.state, 'PUBLISHED'),
        isNotNull(versions.materialsKey),
      ),
    )
    .for('share');
  if (
    !version ||
    version.details.origin === 'rastra' ||
    version.rights === 'refused' ||
    version.rights === 'storage'
  )
    return null;
  // 이관판은 공개 원문이 아니라 Sphinx 편집본과 해시가 일치해야 한다.
  if (version.rights !== 'serve' && !bundledMaterial(version)) return null;
  return version;
}

async function reserve(
  tx: Transaction,
  browser: string,
  dailyLimit: number,
): Promise<void> {
  const hour = Math.floor(Date.now() / 3600000);
  const day = Math.floor(hour / 24);
  const dayBucket = 'day:' + day;
  const reserved = await tx
    .insert(limits)
    .values([
      {
        bucket: dayBucket,
        issued: 1,
        expiresAt: new Date((day + 1) * 86400000),
      },
      {
        bucket: hash(browser + ':' + hour),
        issued: 1,
        expiresAt: new Date((hour + 1) * 3600000),
      },
    ])
    .onConflictDoUpdate({
      target: limits.bucket,
      set: { issued: sql`${limits.issued} + 1` },
      setWhere: sql`${limits.issued} < case when ${limits.bucket} = ${dayBucket} then ${dailyLimit}::int else 3 end`,
    })
    .returning({ bucket: limits.bucket });
  if (reserved.length !== 2)
    fail(
      'TRIAL_LIMIT',
      '체험 시작 한도에 도달했어요. 나중에 다시 시도해 주세요.',
      429,
    );
}

function unavailable(): never {
  fail('NOT_AVAILABLE', '지금은 이 문제의 체험을 시작할 수 없어요.', 403);
}

@Injectable()
export class GuestService {
  private readonly logger = new Logger(GuestService.name);

  constructor(
    private readonly store: WorkspaceStore,
    private readonly config: WorkspaceConfig,
    private readonly files: WorkspaceStorage,
  ) {}

  ensureOpen(): void {
    if (!issuance(this.config)) unavailable();
  }

  async info(
    browser: string | undefined,
    problemId: string,
  ): Promise<TrialInfo> {
    const policy = issuance(this.config);
    const version = policy
      ? await this.store.db.transaction((tx) =>
          publicVersion(tx, problemId, policy),
        )
      : null;
    const records = browser
      ? await this.store.db
          .select({ attempt: w })
          .from(w)
          .innerJoin(guests, eq(w.guestId, guests.id))
          .where(
            and(
              eq(guests.browserHash, browser),
              liveTrial(),
              or(
                isNull(w.endedAt),
                and(eq(w.problemId, problemId), eq(w.state, 'SUBMITTED')),
              ),
            ),
          )
          .orderBy(desc(w.createdAt))
          .limit(100)
      : [];
    return {
      available: version !== null,
      problemVersionId: version?.id ?? null,
      durationSeconds: version?.durationSeconds ?? null,
      retentionHours: policy?.GUEST_TRIAL_RETENTION_HOURS ?? 24,
      attempts: records
        .filter(({ attempt }) => attempt.problemId === problemId)
        .map(({ attempt }) => status(attempt)),
      activeProblemId:
        records.find(({ attempt }) => !attempt.endedAt)?.attempt.problemId ??
        null,
    };
  }

  async create(
    browser: string,
    body: TrialCreate,
    key: string | undefined,
  ): Promise<WorkspaceStatus> {
    const policy = issuance(this.config);
    if (!policy) unavailable();
    if (!key || !/^[\w.-]{1,128}$/.test(key))
      fail('IDEMPOTENCY_KEY', '요청 식별자가 필요합니다.', 400);
    const { problemId, problemVersionId, consent } = body;
    return this.store.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(1397770329, hashtext(${browser}))`,
      );
      const [previous] = await tx
        .select({ attempt: w })
        .from(guests)
        .innerJoin(w, eq(w.guestId, guests.id))
        .where(
          and(
            eq(guests.browserHash, browser),
            or(eq(guests.requestKey, key), isNull(w.endedAt)),
            liveTrial(),
          ),
        )
        .orderBy(desc(sql`${guests.requestKey} = ${key}`))
        .limit(1);
      if (previous) {
        const a = previous.attempt;
        if (
          a.problemId !== problemId ||
          a.problemVersionId !== problemVersionId
        )
          fail(
            'ACTIVE',
            '진행 중인 체험으로 돌아가거나 기존 기록을 삭제해 주세요.',
          );
        return status(a);
      }
      if ((await publicVersion(tx, problemId, policy))?.id !== problemVersionId)
        unavailable();
      const { allowedModels, ...problem } = await settingsForAttempt(
        tx,
        this.config,
        problemId,
        problemVersionId,
      );
      if (
        !('problemVersionId' in problem) ||
        problem.problemVersionId !== problemVersionId
      )
        unavailable();
      await admitTrial(tx, this.config);
      await reserve(tx, browser, policy.GUEST_TRIAL_DAILY_LIMIT);
      const [guest] = await tx
        .insert(guests)
        .values({ browserHash: browser, requestKey: key })
        .returning({ id: guests.id });
      const [created] = await tx
        .insert(w)
        .values({
          ...problem,
          problemId,
          guestId: guest.id,
          state: 'PREPARING',
          runtime: 'kubernetes',
          runtimeId: this.config.runtimeId,
          consentAt: new Date(),
          consentVersion: consent.version,
          training: false,
          provider: 'pi',
          retentionHours: policy.GUEST_TRIAL_RETENTION_HOURS,
        })
        .returning();
      await tx.insert(tasks).values({
        attemptId: created.id,
        generation: created.generation,
        podSpec: restrictModels(policy.podSpec, allowedModels),
      });
      return status(created);
    });
  }

  async revoke(browser: string, id: string): Promise<boolean> {
    return this.store.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(1397770329, hashtext(${browser}))`,
      );
      const [target] = await tx
        .select({ id: w.id })
        .from(w)
        .innerJoin(guests, eq(w.guestId, guests.id))
        .where(and(eq(guests.browserHash, browser), eq(w.id, id)))
        .for('update', { of: w });
      if (!target) fail('FORBIDDEN', '본인의 기록만 삭제할 수 있어요.', 403);
      await tx
        .update(w)
        .set(revocation())
        .where(
          and(eq(w.id, id), isNotNull(w.guestId), isNull(w.trialRevokedAt)),
        );
      const [other] = await tx
        .select({ id: w.id })
        .from(w)
        .innerJoin(guests, eq(w.guestId, guests.id))
        .where(and(eq(guests.browserHash, browser), liveTrial()))
        .limit(1);
      return !other;
    });
  }

  async clean(): Promise<void> {
    if (this.config.runtime !== 'kubernetes') return;
    const db = this.store.db;
    const now = new Date();
    const scope = and(
      isNotNull(w.guestId),
      eq(w.runtimeId, this.config.runtimeId),
    );
    await db.delete(limits).where(lte(limits.expiresAt, now));
    await db
      .update(w)
      .set(revocation())
      .where(
        and(
          scope,
          isNull(w.trialRevokedAt),
          or(
            lte(w.trialExpiresAt, now),
            inArray(w.state, ['ABANDONED', 'INVALIDATED', 'INCOMPLETE']),
          ),
        ),
      );
    // 업로드용 서명 URL이 5분간 살아 있어 늦게 도착한 객체까지 함께 정리한다.
    const expired = await db
      .select()
      .from(w)
      .where(
        and(
          scope,
          isNotNull(w.cleanedAt),
          lte(w.trialRevokedAt, new Date(now.getTime() - 5 * minute)),
          or(isNull(w.analysisLeaseUntil), lte(w.analysisLeaseUntil, now)),
        ),
      )
      .orderBy(w.trialRevokedAt)
      .limit(10);
    await Promise.all(
      expired.map(async (attempt) => {
        const guestId = attempt.guestId;
        if (!guestId) return;
        try {
          await this.files.eraseGuest(attempt);
          // Worker에는 회원 응시를 삭제할 권한이 없다. 체험 소유자의 FK로만 정리한다.
          await db.delete(guests).where(
            and(
              eq(guests.id, guestId),
              exists(
                db
                  .select({ id: w.id })
                  .from(w)
                  .where(
                    and(
                      eq(w.id, attempt.id),
                      eq(w.guestId, guests.id),
                      isNotNull(w.trialRevokedAt),
                    ),
                  ),
              ),
            ),
          );
        } catch {
          this.logger.warn('체험 기록 삭제 재시도 ' + attempt.id);
        }
      }),
    );
  }
}

// 종료된 응시는 제출 상태를 보존해 실행 환경 정리와 제출본 삭제를 분리한다.
function revocation() {
  return {
    trialRevokedAt: new Date(),
    state: sql`case when ${w.endedAt} is null then 'ABANDONED' else ${w.state} end`,
    endedAt: sql`coalesce(${w.endedAt},now())`,
    wakeAt: sql`case when ${w.cleanedAt} is null then now() end`,
  };
}
