import { codexModels } from './musinsa-codex.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { podSettings } from './pod-spec.js';
import { RAON_MODEL } from '@project-c/contracts/raon';
import { Injectable } from '@nestjs/common';
import {
  assessmentType,
  workspaceConsentVersion,
  type PracticeHistory,
  type WorkspaceConsent,
  type WorkspaceCreate,
  type WorkspaceStart,
  type WorkspaceSubmit,
  type WorkspaceStatus,
} from '@project-c/contracts';
import {
  problemVersions as v,
  writtenReviews,
  workspaces as w,
  workspaceConsents as consent,
  workspaceRequests as r,
  workspaceTasks as tasks,
  workspaceTickets as tickets,
} from '@project-c/database';
import { and, count, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import { admission, admitTrial } from './workspace-admission.js';
import { prepareBrowserAnswers } from './browser-answers.js';
import { GatewayLink } from './gateway-link.js';
import { PreparationProgress } from './preparation-progress.js';
import {
  attemptStatus,
  settingsForAttempt,
} from '../catalog/attempt-version.js';
import { WorkspaceConfig } from './workspace-config.js';
import {
  type Attempt,
  assertOwner,
  canConnect,
  expired,
  fail,
  hash,
  holdWindow,
  isBrowserAssessment,
  isHeld,
  isWorking,
  loginExpired,
  loginWindow,
  required,
  resumedDeadline,
  status,
  ticketLifetime,
} from './workspace-policy.js';
import { visibleFiles, WorkspaceStorage } from './workspace-storage.js';
import {
  WorkspaceStore,
  type Transaction,
  type Owner,
  ownedBy,
  liveTrial,
  current,
} from './workspace-store.js';

type Receipt = (typeof r.$inferSelect)['result'];

// 클라이언트가 보낸 유형은 사용하지 않는다. settingsForAttempt가 확정한 공개판만 확인한다.
async function browserProblem(
  tx: Transaction,
  problemId: string,
  versionId: string,
): Promise<boolean> {
  if (!problemId.startsWith('rastra-')) return false;
  const [version] = await tx
    .select({ details: v.details })
    .from(v)
    .where(
      and(
        eq(v.id, versionId),
        eq(v.problemId, problemId),
        eq(v.state, 'PUBLISHED'),
        eq(v.rights, 'serve'),
      ),
    );
  return (
    version?.details.origin === 'rastra' &&
    assessmentType.safeParse(version.details.rastraKind).success
  );
}

function answerConflict(): never {
  fail(
    'ANSWER_CONFLICT',
    '다른 화면에서 답안이 변경됐어요. 새로고침한 뒤 확인해 주세요.',
  );
}

function signature(
  key: string | undefined,
  body: unknown,
): { key: string; digest: string } {
  if (!key || !/^[\w.-]{1,128}$/.test(key))
    fail('IDEMPOTENCY_KEY', '요청 식별자가 필요합니다.', 400);
  return { key, digest: hash(JSON.stringify(body)) };
}

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly store: WorkspaceStore,
    private readonly config: WorkspaceConfig,
    private readonly gateway: GatewayLink,
    private readonly files: WorkspaceStorage,
    private readonly progress: PreparationProgress,
  ) {}

  codingModels() {
    if (!this.config.enabled || this.config.runtime !== 'kubernetes') return [];
    const settings = this.config.settings();
    return 'podSpec' in settings
      ? (settings.podSpec.pi?.models.map((m) => m.id) ?? [])
      : [];
  }
  async consent(userId: string) {
    const [saved] = await this.store.db
      .select()
      .from(consent)
      .where(eq(consent.userId, userId));
    return {
      required: saved?.version !== workspaceConsentVersion,
      training: saved?.training ?? false,
      acceptedAt: saved?.acceptedAt.toISOString() ?? null,
    };
  }
  async agree(userId: string, body: WorkspaceConsent) {
    const choice = {
      training: body.training,
      version: body.version,
      acceptedAt: new Date(),
      revokedAt: null,
    };
    await this.store.db
      .insert(consent)
      .values({ userId, ...choice })
      .onConflictDoUpdate({
        target: consent.userId,
        set: choice,
        setWhere: sql`${consent.version}<>${body.version}`,
      });
    return this.consent(userId);
  }
  async withdraw(userId: string) {
    await this.store.db.transaction(async (tx) => {
      await tx
        .update(consent)
        .set({ training: false, revokedAt: new Date(), erasePending: true })
        .where(and(eq(consent.userId, userId), eq(consent.training, true)));
      await tx.update(w).set({ training: false }).where(eq(w.userId, userId));
    });
    return this.consent(userId);
  }

  private async cached(
    tx: Transaction,
    userId: string,
    request: { key: string; digest: string },
  ): Promise<Receipt | undefined> {
    const [prior] = await tx
      .select()
      .from(r)
      .where(and(eq(r.userId, userId), eq(r.key, request.key)));
    if (prior && prior.digest !== request.digest)
      fail('KEY_CONFLICT', '같은 요청 식별자에 다른 요청이 있습니다.');
    return prior?.result;
  }
  async create(
    userId: string,
    {
      problemId,
      problemVersionId,
      musinsaCodex,
      hold = false,
    }: WorkspaceCreate,
    key: string | undefined,
  ): Promise<Receipt> {
    if (
      musinsaCodex &&
      (problemId !== 'musinsa' ||
        hold ||
        this.config.runtime !== 'kubernetes' ||
        !process.env.AI_GATEWAY_URL)
    )
      fail('MODEL', '무신사 Codex 연습을 사용할 수 없습니다.', 403);
    const request = signature(
      key,
      musinsaCodex
        ? ['create-codex', problemId, problemVersionId]
        : problemVersionId
          ? ['create', problemId, problemVersionId]
          : ['create', problemId],
    );
    return this.store.db.transaction(async (tx) => {
      // 동의 행은 회원별로 하나다. 회원 테이블에 UPDATE 권한을 주지 않고 생성과 철회를 직렬화한다.
      const [choice] = await tx
        .select()
        .from(consent)
        .where(eq(consent.userId, userId))
        .for('update');
      if (!choice || choice.version !== workspaceConsentVersion)
        fail('CONSENT', '기록 항목을 확인하고 동의해 주세요.', 403);
      const prior = await this.cached(tx, userId, request);
      if (prior) return prior;
      this.config.ensureEnabled();
      const [active] = await tx
        .select({ attemptId: w.id, state: w.state, problemId: w.problemId })
        .from(w)
        .where(and(eq(w.userId, userId), isNull(w.endedAt)))
        .limit(1);
      // 진행 중인 같은 문제만 기존 판으로 바로 돌아간다. 다른 문제의 접근 권한은 여전히 확인한다.
      if (active && active.problemId !== problemId) {
        await settingsForAttempt(tx, this.config, problemId, problemVersionId);
      }
      if (musinsaCodex && active && active.problemId === problemId)
        fail('ACTIVE', '이미 진행 중인 무신사 연습을 먼저 마쳐 주세요.', 409);
      let result: Receipt | undefined = active
        ? { attemptId: active.attemptId, state: active.state }
        : undefined;
      if (!result) {
        const { allowedModels, ...problem } = await settingsForAttempt(
          tx,
          this.config,
          problemId,
          problemVersionId,
        );
        const browser =
          'problemVersionId' in problem &&
          (await browserProblem(tx, problemId, problem.problemVersionId));
        const state = browser
          ? 'READY'
          : await admission(tx, this.config, true);
        const prepareUntil = hold
          ? new Date(Date.now() + holdWindow)
          : browser
            ? new Date(Date.now() + loginWindow)
            : null;
        const [created] = await tx
          .insert(w)
          .values({
            userId,
            problemId,
            state,
            runtime: this.config.runtime,
            runtimeId:
              this.config.runtime === 'kubernetes'
                ? this.config.runtimeId
                : null,
            wakeAt: browser
              ? prepareUntil
              : state === 'QUEUED'
                ? null
                : new Date(),
            prepareUntil,
            ...(browser ? { provider: 'assessment', loginReady: true } : {}),
            ...problem,
            consentAt: choice.acceptedAt,
            consentVersion: choice.version,
            training: choice.training,
          })
          .returning({ attemptId: w.id, state: w.state });
        if (!browser) {
          await tx.insert(tasks).values({
            attemptId: created.attemptId,
            generation: 1,
            ...this.config.settings(
              undefined,
              undefined,
              userId,
              musinsaCodex
                ? codexModels(problemId, allowedModels)
                : allowedModels,
            ),
          });
        }
        result = created;
      }
      await tx
        .insert(r)
        .values({ userId, ...request, attemptId: result.attemptId, result });
      return result;
    });
  }
  async history(userId: string): Promise<PracticeHistory> {
    // 한 문제를 다시 풀어도 이전 제출의 파일과 평가는 응시 ID에 남는다.
    const rows = await this.store.db
      .select({
        attemptId: w.id,
        problemId: w.problemId,
        submittedAt: sql<Date>`coalesce(${w.endedAt}, ${w.createdAt})`.mapWith(
          w.createdAt,
        ),
        round:
          sql<number>`row_number() over (partition by ${w.problemId} order by ${w.createdAt}, ${w.id})`.mapWith(
            Number,
          ),
        reviewed: sql<boolean>`${writtenReviews.attemptId} is not null or
          (coalesce(${w.provider} = 'assessment',false) and exists (
            select 1 from workspace_requests wr where wr.attempt_id=${w.id} and wr.user_id=${w.userId}
              and wr.key like 'sphinx-grade/v1/%' and wr.result->>'state'='complete'
          ))`,
      })
      .from(w)
      .leftJoin(writtenReviews, eq(writtenReviews.attemptId, w.id))
      .where(and(eq(w.userId, userId), eq(w.state, 'SUBMITTED')))
      .orderBy(desc(w.createdAt), desc(w.id));
    return rows.map((row) => ({
      ...row,
      submittedAt: row.submittedAt.toISOString(),
    }));
  }
  async latest(
    userId: string,
    problemId: string,
    state?: 'SUBMITTED',
  ): Promise<WorkspaceStatus | null> {
    // 이어 풀기는 최신 응시를, 결과 화면은 재응시 중에도 마지막으로 제출한 응시를 찾는다.
    const [a] = await this.store.db
      .select()
      .from(w)
      .where(
        and(
          eq(w.userId, userId),
          eq(w.problemId, problemId),
          state && eq(w.state, state),
        ),
      )
      .orderBy(desc(w.createdAt))
      .limit(1);
    return a ? this.describe(a) : null;
  }
  async get(userId: Owner, id: string): Promise<WorkspaceStatus> {
    return this.describe(await this.store.owned(userId, id));
  }
  private async describe(a: Attempt): Promise<WorkspaceStatus> {
    const view = await attemptStatus(this.store.db, a);
    if (a.state === 'QUEUED') {
      const [place] = await this.store.db
        .select({ n: count() })
        .from(w)
        .where(
          and(
            eq(w.state, 'QUEUED'),
            eq(w.runtimeId, this.config.runtimeId),
            lte(w.queueOrder, a.queueOrder),
          ),
        );
      return { ...view, queuePosition: Math.max(1, place.n) };
    }
    if (a.runtime === 'kubernetes' && a.state === 'PREPARING') {
      const task = await this.store.task(a);
      return {
        ...view,
        preparing: {
          stage: task.stage ?? 'placing',
          since: task.createdAt.toISOString(),
        },
      };
    }
    return { ...view, preparing: this.progress.find(a) };
  }

  async ticket(userId: Owner, id: string) {
    const a = await this.store.owned(userId, id);
    if (
      !canConnect(a) ||
      (a.state === 'READY' && loginExpired(a)) ||
      (a.state === 'RUNNING' && !a.pausedAt && expired(a.deadlineAt))
    ) {
      fail('NOT_READY', '아직 연결할 수 없는 상태입니다.');
    }
    const ticket = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + ticketLifetime);
    await this.store.db.insert(tickets).values({
      attemptId: id,
      generation: a.generation,
      hash: hash(ticket),
      expiresAt,
    });
    const url = new URL('/ws/v1/attempts/' + id, this.config.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      wsUrl: url.toString(),
      ticket,
      expiresAt: expiresAt.toISOString(),
    };
  }
  /** 풀이 화면을 열었다. 미리 만든 환경이면 이때부터 로그인 시간을 잰다. 여러 번 불러도 늘어나지 않는다. */
  async enter(userId: Owner, id: string): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    if (!isHeld(a)) return this.describe(a);
    const prepareUntil =
      a.state === 'READY' ? new Date(Date.now() + loginWindow) : null;
    const updated = await this.store.update(
      { ...a, lease: null },
      {
        // 아직 준비하는 중이면 준비를 마쳤을 때 정한다.
        prepareUntil,
        ...(isBrowserAssessment(a) ? { wakeAt: prepareUntil } : {}),
      },
    );
    return this.describe(updated);
  }
  /** 풀지 않고 준비 화면을 나갔다. 이미 풀이 화면을 연 응시는 그대로 둔다. */
  async release(userId: string, id: string): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    return isHeld(a) ? this.abandon(userId, id) : status(a);
  }
  async extend(userId: Owner, id: string): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    if (
      a.state !== 'READY' ||
      a.startedAt ||
      a.extended ||
      !expired(a.prepareUntil) ||
      loginExpired(a)
    ) {
      fail('EXTENSION', '선택 시간에 한 번만 연장할 수 있습니다.');
    }
    const prepareUntil = new Date(Date.now() + loginWindow);
    const [updated] = await this.store.db
      .update(w)
      .set({
        extended: true,
        prepareUntil,
        ...(isBrowserAssessment(a) ? { wakeAt: prepareUntil } : {}),
      })
      .where(and(current(a), eq(w.extended, false)))
      .returning();
    return status(required(updated));
  }
  async start(
    userId: Owner,
    id: string,
    body: WorkspaceStart,
  ): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    const browser = isBrowserAssessment(a);
    if (a.guestId && body.provider !== 'pi') {
      fail('MODEL', '체험에서는 Pi를 선택해 주세요.', 403);
    }
    if (browser && (body.provider !== 'raon' || body.model !== RAON_MODEL))
      fail('MODEL', '사용 가능한 도구를 선택해 주세요.');
    if (
      !browser &&
      a.model &&
      (a.model !== body.model || a.provider !== body.provider)
    )
      fail('FIXED', '처음 선택한 AI와 모델로만 재개할 수 있습니다.');
    if (a.state === 'RUNNING') return this.describe(a);
    if (a.state !== 'READY' || expired(a.prepareUntil))
      fail('NOT_READY', '시작 가능 시간을 확인해 주세요.');
    if (browser) {
      // 무응답으로 마감되더라도 제출 가능한 초기 답안을 확보한 뒤 시간을 잰다.
      const checkpoint = await prepareBrowserAnswers(this.files, a, this.store);
      const startedAt = new Date();
      if (expired(a.prepareUntil, startedAt.getTime()))
        fail('TIMEOUT', '준비 시간이 만료됐습니다.');
      const deadlineAt = new Date(
        startedAt.getTime() + a.durationSeconds * 1000,
      );
      return this.describe(
        await this.store.update(
          { ...a, lease: null },
          {
            state: 'RUNNING',
            model: body.model,
            startedAt,
            deadlineAt,
            prepareUntil: null,
            lastCheckpoint: checkpoint,
            lastValid: checkpoint,
            lastValidAt: startedAt,
            wakeAt: deadlineAt,
            notice: null,
          },
        ),
      );
    }
    if (a.runtime === 'kubernetes' && body.provider === 'pi') {
      const task = await this.store.task(a);
      const spec = podSettings.parse(task.podSpec);
      if (!spec.pi?.models.some((m) => m.id === body.model))
        fail('MODEL', '이 문제에서 선택할 수 없는 모델입니다.', 403);
    }
    const check = await this.gateway.check(a);
    if (!check.loginReady)
      fail('LOGIN_REQUIRED', 'AI 연결을 먼저 확인해 주세요.');
    if (
      (check.provider ?? 'raon') !== body.provider ||
      !check.models.includes(body.model)
    )
      fail('MODEL', '사용 가능한 도구를 선택해 주세요.');
    await this.gateway.command(a, 'select', { model: body.model }, 30000);
    const now = Date.now();
    if (expired(a.prepareUntil, now))
      fail('TIMEOUT', '준비 시간이 만료됐습니다.');
    const deadlineAt =
      resumedDeadline(a, now) ?? new Date(now + a.durationSeconds * 1000);
    if (expired(deadlineAt)) fail('TIMEOUT', '풀이 시간이 끝났습니다.');
    // 자료를 내려받을 권한은 서버의 시작 확정 이후에만 생긴다.
    const [running] = await this.store.db
      .update(w)
      .set({
        state: 'RUNNING',
        ...body,
        startedAt: a.startedAt ?? new Date(now),
        ...(a.guestId
          ? { lastActivityAt: new Date(now), trialExpiresAt: null }
          : {}),
        systemCheckedAt: new Date(now),
        deadlineAt,
        prepareUntil: null,
        pausedAt: null,
        faultAt: null,
        loginReady: true,
        notice: null,
        disconnectedAt: null,
        wakeAt: new Date(),
      })
      .where(
        and(
          current(a),
          eq(w.taskId, required(a.taskId)),
          a.guestId ? liveTrial() : undefined,
        ),
      )
      .returning();
    if (!running) fail('CHANGED', '이미 상태가 변경됐습니다.');
    try {
      await this.gateway.command(
        running,
        'start',
        {
          model: body.model,
          deadlineAt: deadlineAt.toISOString(),
          restore: !!a.startedAt,
          provider: body.provider,
        },
        60000,
      );
      return this.describe(running);
    } catch {
      const [recovering] = await this.store.db
        .update(w)
        .set({
          state: 'RECOVERING',
          faultAt: new Date(),
          pausedAt: new Date(now),
          notice: '자료 준비에 실패해 시간을 멈추고 복구 중입니다.',
          wakeAt: new Date(),
        })
        .where(current(running))
        .returning();
      return status(required(recovering));
    }
  }
  async resume(userId: Owner, id: string): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    if (a.state !== 'AWAY' || isBrowserAssessment(a)) {
      if (a.endedAt) fail('ENDED', '종료된 응시입니다.');
      return status(a);
    }
    if (expired(a.deadlineAt)) fail('TIMEOUT', '풀이 시간이 끝났습니다.');
    if (a.taskId)
      fail(
        'RETIRING',
        '기존 환경을 정리하고 있습니다. 잠시 후 재입장해 주세요.',
        503,
      );
    const previous = await this.store.task(a);
    return this.store.db.transaction(async (tx) => {
      if (a.guestId) await admitTrial(tx, this.config);
      const [next] = await tx
        .update(w)
        .set({
          generation: a.generation + 1,
          state: 'PREPARING',
          taskId: null,
          loginReady: false,
          disconnectedAt: null,
          heartbeatAt: null,
          backupErrorAt: null,
          wakeAt: new Date(),
          notice: '저장한 파일을 복원합니다.',
        })
        .where(and(current(a), a.guestId ? liveTrial() : undefined))
        .returning();
      if (!next) fail('CHANGED', '이미 복원을 시작했습니다.');
      await tx.insert(tasks).values({
        attemptId: id,
        generation: next.generation,
        ...this.config.settings(previous, a.provider),
      });
      return status(next);
    });
  }
  async leave(userId: Owner, id: string): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    if (a.state === 'SAVING' || a.state === 'AWAY') return status(a);
    if (!isWorking(a))
      fail('NOT_RUNNING', '풀이 중에만 임시로 나갈 수 있습니다.');
    if (isBrowserAssessment(a)) return status(a);
    return status(
      await this.store.update(
        { ...a, lease: null },
        {
          state: 'SAVING',
          disconnectedAt: new Date(),
          wakeAt: new Date(),
          notice: '작업 파일과 대화를 저장하고 있습니다.',
        },
      ),
    );
  }
  async abandon(userId: Owner, id: string): Promise<WorkspaceStatus> {
    const a = await this.store.owned(userId, id);
    if (a.state === 'ABANDONED') return status(a);
    if (a.endedAt || a.state === 'SUBMITTING')
      fail('ENDED', '제출 처리 중이거나 종료된 응시입니다.');
    return status(
      await this.store.update(
        { ...a, lease: null },
        {
          state: 'ABANDONED',
          endedAt: new Date(),
          wakeAt: new Date(),
          notice: '응시를 포기했습니다.',
        },
      ),
    );
  }
  async submit(
    userId: Owner,
    id: string,
    body: WorkspaceSubmit,
    key: string | undefined,
  ): Promise<Receipt> {
    const request = signature(key, ['submit', id, body]);
    if (typeof userId === 'string') {
      const prior = await this.store.db.transaction((tx) =>
        this.cached(tx, userId, request),
      );
      if (prior) return prior;
    }
    const a = await this.store.owned(userId, id);
    if (
      a.guestId &&
      a.submissionId &&
      (a.state === 'SUBMITTING' || a.state === 'SUBMITTED')
    ) {
      return { attemptId: id, state: a.state, submissionId: a.submissionId };
    }
    if (!isWorking(a))
      fail('NOT_RUNNING', '진행 중인 응시만 제출할 수 있습니다.');
    const browser = isBrowserAssessment(a);
    if (browser) {
      if (!a.lastCheckpoint || body.revision !== hash(a.lastCheckpoint))
        answerConflict();
    } else {
      const info = await this.gateway.check(a);
      if (info.bytes > a.submissionLimit)
        fail(
          'OVERSIZE',
          '제출 용량을 초과했습니다. 파일을 삭제해 주세요.',
          413,
        );
      if (info.busy && !body.stopActiveRun)
        fail('BUSY', 'AI가 작업 중입니다. 작업을 중단하고 제출할까요?');
      if (info.warnings.length && !body.confirmWarnings)
        fail('README', info.warnings.join(' '));
      await this.gateway.command(a, 'freeze', { manual: true, ...body });
    }
    try {
      return await this.store.db.transaction(async (tx) => {
        const [locked] = await tx
          .select({
            id: w.id,
            lastCheckpoint: w.lastCheckpoint,
            state: w.state,
            submissionId: w.submissionId,
          })
          .from(w)
          .where(
            and(
              eq(w.id, id),
              ownedBy(userId),
              a.guestId ? liveTrial() : undefined,
            ),
          )
          .for('update');
        assertOwner(locked);
        if (typeof userId === 'string') {
          const retry = await this.cached(tx, userId, request);
          if (retry) return retry;
        } else if (
          locked.submissionId &&
          (locked.state === 'SUBMITTING' || locked.state === 'SUBMITTED')
        ) {
          return {
            attemptId: id,
            state: locked.state,
            submissionId: locked.submissionId,
          };
        }
        // 소유 행을 잠그는 동안 다른 탭에서 저장을 마쳤다면 새 답안을 덮지 않는다.
        if (browser && locked.lastCheckpoint !== a.lastCheckpoint)
          answerConflict();
        const submissionId = randomUUID();
        const [changed] = await tx
          .update(w)
          .set({
            state: 'SUBMITTING',
            submissionId,
            submittingAt: new Date(),
            wakeAt: new Date(),
            notice: '제출 파일과 기록을 저장하고 있습니다.',
          })
          .where(
            and(
              current(a),
              browser ? sql`${w.deadlineAt} > clock_timestamp()` : undefined,
            ),
          )
          .returning({ attemptId: w.id, state: w.state });
        if (!changed) fail('CHANGED', '제출 상태를 확인해 주세요.');
        const result = { ...changed, submissionId };
        if (typeof userId === 'string') {
          await tx
            .insert(r)
            .values({ userId, ...request, attemptId: id, result });
        }
        return result;
      });
    } catch (error) {
      if (browser) throw error;
      // DB 응답이 유실됐다면 다시 읽어서 확정 전이라고 확인되는 경우만 편집을 재개한다.
      const fresh = await this.store.owned(userId, id).catch(() => null);
      if (fresh && fresh.taskId === a.taskId && isWorking(fresh)) {
        await this.gateway
          .command(fresh, 'reopen', {
            deadlineAt: fresh.deadlineAt?.toISOString(),
          })
          .catch(() => undefined);
      }
      throw error;
    }
  }
  async submission(userId: Owner, id: string, path?: string) {
    const a = await this.store.owned(userId, id);
    if (a.state !== 'SUBMITTED' || !a.submissionRef)
      fail('PENDING', '저장을 마친 제출본만 열 수 있습니다.');
    const [review] = await this.store.db
      .select({ id: writtenReviews.attemptId })
      .from(writtenReviews)
      .where(eq(writtenReviews.attemptId, id));
    if (!review && !isBrowserAssessment(a))
      fail(
        'FORBIDDEN',
        '서술형 평가를 마친 뒤 제출한 파일을 열 수 있어요.',
        403,
      );
    if (path) return this.files.open(a, path);
    const list = await this.files.manifest(a.submissionRef, a);
    return {
      files: visibleFiles(list).map(({ path, size }) => ({ path, size })),
    };
  }
}
