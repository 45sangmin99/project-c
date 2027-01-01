import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CONSENT_NOTICE_VERSION,
  getRequiredConsents,
  attemptSchema,
  gradeTrial,
  publishedAssessmentSchema,
  toTrialExam,
  type Attempt,
  type ExamSession,
  type SendWork,
  type Trace,
  type WorkReceipt,
} from '@project-c/contracts';
import {
  type Database,
  assessmentPlans,
  assessmentRuns,
  examInvites,
  examConsents,
  exams,
  proctoringSessions,
} from '@project-c/database';
import { and, eq, sql, inArray, isNull, isNotNull, gt } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { isOpenToday } from './korean-date.js';
import { deleteStaleDrafts } from './stale-drafts.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

function owned(token: string, userId: string) {
  return and(
    eq(examInvites.token, token),
    eq(examInvites.userId, userId),
    isNull(examInvites.withdrawnAt),
  );
}

async function lockInvite(tx: Transaction, token: string, userId: string) {
  const [invite] = await tx
    .select({
      id: examInvites.id,
      state: examInvites.state,
      startedAt: examInvites.startedAt,
      isProctored: exams.isProctored,
      problemId: exams.problemId,
      definition: assessmentPlans.definition,
      open: isOpenToday,
    })
    .from(examInvites)
    .innerJoin(exams, eq(examInvites.examId, exams.id))
    .innerJoin(assessmentPlans, eq(assessmentPlans.examId, exams.id))
    .innerJoin(
      examConsents,
      and(
        eq(examConsents.inviteId, examInvites.id),
        eq(examConsents.userId, userId),
        eq(examConsents.kind, 'records'),
        eq(examConsents.noticeVersion, CONSENT_NOTICE_VERSION),
      ),
    )
    .where(owned(token, userId))
    .for('update', { of: examInvites });
  if (!invite) {
    throw new NotFoundException();
  }
  if (invite.state === 'completed' || (!invite.open && !invite.startedAt)) {
    throw new ConflictException('응시 기간이나 제출 여부를 확인해 주세요.');
  }
  if (invite.isProctored) {
    // 감독 준비에서 이 초대로 시작한 세션이 있어야 문제를 열거나 답안을 저장할 수 있다.
    const [recording] = await tx
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(
        and(
          eq(proctoringSessions.inviteToken, token),
          eq(proctoringSessions.userId, userId),
          eq(proctoringSessions.problemId, invite.problemId),
          eq(proctoringSessions.mode, 'exam'),
          isNotNull(proctoringSessions.startedAt),
          isNull(proctoringSessions.endedAt),
          gt(proctoringSessions.expiresAt, sql`now()`),
        ),
      )
      .limit(1);
    if (!recording || !invite.startedAt || invite.state !== 'in-progress') {
      throw new ConflictException('시험 감독 준비를 먼저 마쳐 주세요.');
    }
    const consented = await tx
      .select({ kind: examConsents.kind })
      .from(examConsents)
      .where(
        and(
          eq(examConsents.inviteId, invite.id),
          eq(examConsents.userId, userId),
          eq(examConsents.noticeVersion, CONSENT_NOTICE_VERSION),
        ),
      );
    if (
      !getRequiredConsents(true).every((kind) =>
        consented.some((row) => row.kind === kind),
      )
    ) {
      throw new ConflictException('시험 감독에 필요한 항목에 동의해 주세요.');
    }
  }
  return {
    ...invite,
    assessment: publishedAssessmentSchema.parse(invite.definition),
  };
}

function buildAttempt(
  invite: Awaited<ReturnType<typeof lockInvite>>,
  startedAt: Date,
  traces: Trace[],
): Attempt {
  return {
    id: invite.id,
    assessmentId: invite.assessment.id,
    assessmentVersion: invite.assessment.version,
    applicantId: invite.id,
    startedAt: startedAt.toISOString(),
    submittedAt: null,
    status: 'in-progress',
    traces,
    results: [],
  };
}

function checkBatch(
  existing: Trace[],
  input: SendWork,
  problemIds: string[],
  frozen: boolean,
): boolean {
  if (input.offset !== existing.length) {
    throw new ConflictException(
      '다른 창에서 응시 기록이 변경됐습니다. 새로고침해 주세요.',
    );
  }
  const ids = new Map(existing.map((trace) => [trace.id, trace]));
  const submissions = new Set<string>();
  const answers = new Set<string>();
  for (const trace of input.traces) {
    if (
      ids.has(trace.id) ||
      !problemIds.includes(trace.problemId) ||
      (trace.parentId !== null &&
        ids.get(trace.parentId)?.problemId !== trace.problemId)
    ) {
      throw new BadRequestException('작업 기록의 연결을 확인해 주세요.');
    }
    const parent =
      trace.parentId === null ? undefined : ids.get(trace.parentId);
    if (frozen || submissions.size === problemIds.length) {
      if (
        trace.actor !== 'applicant' ||
        parent?.type !== 'submission' ||
        (trace.type !== 'answer' &&
          !(trace.type === 'file-edit' && trace.fileName === '이해도.txt'))
      ) {
        throw new ConflictException('제출된 답안은 수정할 수 없습니다.');
      }
      if (trace.type === 'answer') {
        if (!input.finish || answers.has(trace.problemId)) {
          throw new BadRequestException();
        }
        answers.add(trace.problemId);
      }
    } else if (trace.type === 'submission') {
      if (
        (trace.actor !== 'applicant' && trace.actor !== 'system') ||
        submissions.has(trace.problemId)
      ) {
        throw new BadRequestException();
      }
      submissions.add(trace.problemId);
    } else if (
      submissions.size ||
      trace.type === 'answer' ||
      trace.actor === 'system' ||
      (trace.type === 'response' &&
        (trace.actor !== 'ai' || parent?.type !== 'prompt')) ||
      (trace.type === 'execution' &&
        (trace.actor !== 'tool' || parent?.type !== 'file-read')) ||
      trace.type === 'tool-call' ||
      (['prompt', 'file-read', 'file-edit'].includes(trace.type) &&
        trace.actor !== 'applicant')
    ) {
      throw new BadRequestException('잘못된 작업 기록입니다.');
    }
    ids.set(trace.id, trace);
  }
  if (
    (submissions.size > 0 && submissions.size !== problemIds.length) ||
    (input.finish && answers.size !== problemIds.length)
  ) {
    throw new BadRequestException('각 문제의 제출물과 확인 답변이 필요합니다.');
  }
  return submissions.size > 0;
}

@Injectable()
export class AssessmentWorkService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}
  async deleteExpired(): Promise<void> {
    const expired = this.db
      .select({ id: examInvites.id })
      .from(examInvites)
      .innerJoin(exams, eq(exams.id, examInvites.examId))
      .innerJoin(assessmentPlans, eq(assessmentPlans.examId, exams.id))
      .where(
        sql`coalesce(${examInvites.finishedAt},${examInvites.startedAt}) + make_interval(days => ${exams.retentionDays}) < now()`,
      );
    // 검토 이력은 응시 기록에 연결된 외래 키의 cascade로 함께 지운다.
    await this.db
      .delete(assessmentRuns)
      .where(inArray(assessmentRuns.inviteId, expired));
    await deleteStaleDrafts(this.db);
  }

  async start(token: string, userId: string): Promise<ExamSession> {
    return this.db.transaction(async (tx) => {
      const invite = await lockInvite(tx, token, userId);
      let traces: Trace[] = [];
      let startedAt = invite.startedAt;
      if (!startedAt) {
        startedAt = new Date();
        await tx
          .update(examInvites)
          .set({ state: 'in-progress', startedAt })
          .where(owned(token, userId));
        await tx.insert(assessmentRuns).values({ inviteId: invite.id });
      } else {
        // 감독 시험은 준비를 마칠 때 제한 시간이 먼저 시작된다. 재접속 시 기존 기록은 그대로 둔다.
        if (invite.isProctored) {
          await tx
            .insert(assessmentRuns)
            .values({ inviteId: invite.id })
            .onConflictDoNothing();
        }
        const [saved] = await tx
          .select({ traces: assessmentRuns.traces })
          .from(assessmentRuns)
          .where(eq(assessmentRuns.inviteId, invite.id));
        if (!saved) {
          throw new ConflictException();
        }
        traces = attemptSchema.shape.traces.parse(saved.traces);
      }
      return {
        exam: toTrialExam(invite.assessment),
        attempt: buildAttempt(invite, startedAt, traces),
      };
    });
  }

  async append(
    token: string,
    userId: string,
    input: SendWork,
  ): Promise<WorkReceipt> {
    return this.db.transaction(async (tx) => {
      const invite = await lockInvite(tx, token, userId);
      if (!invite.startedAt) {
        throw new ConflictException('응시를 먼저 시작해 주세요.');
      }
      const [run] = await tx
        .select({
          traces: assessmentRuns.traces,
          frozenAt: assessmentRuns.frozenAt,
        })
        .from(assessmentRuns)
        .where(eq(assessmentRuns.inviteId, invite.id));
      if (!run) {
        throw new NotFoundException();
      }
      const traces = attemptSchema.shape.traces.parse(run.traces);
      const { assessment } = invite;
      const freeze = checkBatch(
        traces,
        input,
        assessment.problems.map((p) => p.id),
        !!run.frozenAt,
      );
      const now = new Date();
      // 제한 시간이 지나면 서버에 마지막으로 저장된 초안만 제출할 수 있다.
      const expired =
        now.getTime() >
        invite.startedAt.getTime() + assessment.timeLimitMinutes * 60000;
      if (!run.frozenAt && expired) {
        const drafts = new Map(
          traces
            .filter((t) => t.type === 'file-edit')
            .map((t) => [t.problemId, t.output]),
        );
        traces.push(
          ...assessment.problems.map((problem): Trace => ({
            id: crypto.randomUUID(),
            problemId: problem.id,
            parentId: null,
            type: 'submission',
            actor: 'system',
            timestamp: now.toISOString(),
            fileName: '답안.txt',
            input: '시간 종료로 자동 제출',
            output: drafts.get(problem.id) ?? '',
          })),
        );
      } else {
        traces.push(...input.traces);
      }
      if (Buffer.byteLength(JSON.stringify(traces)) > 8 * 1024 * 1024) {
        throw new BadRequestException('응시 기록 용량을 초과했습니다.');
      }
      const frozenAt = run.frozenAt ?? (freeze || expired ? now : null);
      const results = input.finish
        ? gradeTrial(assessment, buildAttempt(invite, invite.startedAt, traces))
            .results
        : [];
      await tx
        .update(assessmentRuns)
        .set({ traces, frozenAt, results })
        .where(
          and(
            eq(assessmentRuns.inviteId, invite.id),
            sql`exists (select 1 from ${examInvites} where ${owned(token, userId)} and ${examInvites.id}=${assessmentRuns.inviteId})`,
          ),
        );
      if (input.finish) {
        await tx
          .update(examInvites)
          .set({ state: 'completed', finishedAt: now })
          .where(owned(token, userId));
      }
      return {
        count: traces.length,
        completed: input.finish,
        reload: expired && !run.frozenAt,
      };
    });
  }
}
