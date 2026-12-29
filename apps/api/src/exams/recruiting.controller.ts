import { readRounds, saveRound } from './recruiting-rounds.js';
import { randomUUID } from 'node:crypto';
import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  MAX_EXAM_INVITES,
  hiringActionSchema,
  listInvitableStages,
  type HiringAction,
  type HiringData,
} from '@project-c/contracts';
import {
  type Database,
  createInviteToken,
  applications as people,
  openings as jobs,
  hiringEvents as events,
  examInvites as invites,
  exams,
  hiringTrials as trials,
  hiringEntries,
  hiringRounds,
  identityUsers,
  memberships,
} from '@project-c/database';
import {
  and,
  eq,
  desc,
  isNull,
  inArray,
  sql,
  getTableColumns,
} from 'drizzle-orm';
import { z } from 'zod';
import { User, UserGuard } from '../identity/user.guard.js';
import type { CurrentUser } from '../identity/access-token.js';
import { DATABASE } from '../database/database.module.js';
import { hasEnded } from './korean-date.js';

import { authorize, requireManager, type Tx } from './recruiting-access.js';

const sampleExam = '00000000-0000-4000-8000-000000000001';
const sampleOrg = '00000000-0000-4000-8000-000000001000';
function enabled(org: string) {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.HIRING_TRIALS === 'true' &&
    org === sampleOrg
  );
}
const id = { schema: z.uuid() };

@UseGuards(UserGuard)
@ApiTags('채용 관리')
@Controller('company/recruiting/:org')
export class RecruitingController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(
    @User() user: CurrentUser,
    @Param('org', id) org: string,
  ): Promise<HiringData> {
    return this.db.transaction(
      async (tx) => {
        await authorize(tx, user.id, org);
        const owned = eq(jobs.organizationId, org);
        const history = await tx
          .select({
            personId: events.personId,
            message: events.message,
            at: events.at,
            author: identityUsers.name,
          })
          .from(events)
          .innerJoin(people, eq(people.id, events.personId))
          .innerJoin(jobs, eq(jobs.id, people.jobId))
          .innerJoin(identityUsers, eq(identityUsers.id, events.authorId))
          .where(owned)
          .orderBy(desc(events.at));
        return {
          ...(await readRounds(tx, org)),
          trialExamId: enabled(org) ? sampleExam : null,
          trials: enabled(org)
            ? (
                await tx
                  .select(getTableColumns(trials))
                  .from(trials)
                  .innerJoin(people, eq(people.id, trials.personId))
                  .innerJoin(jobs, eq(jobs.id, people.jobId))
                  .where(and(owned, eq(jobs.examId, sampleExam)))
                  .orderBy(desc(trials.sentAt))
              ).map((t) => ({
                ...t,
                sentAt: t.sentAt.toISOString(),
                startedAt: t.startedAt?.toISOString() ?? null,
                submittedAt: t.submittedAt?.toISOString() ?? null,
              }))
            : [],
          members: await tx
            .select({ id: identityUsers.id, name: identityUsers.name })
            .from(memberships)
            .innerJoin(identityUsers, eq(memberships.userId, identityUsers.id))
            .where(eq(memberships.organizationId, org))
            .orderBy(identityUsers.name),
          jobs: (
            await tx
              .select({
                id: jobs.id,
                title: jobs.title,
                createdAt: jobs.createdAt,
                intake: jobs.intake,
                department: jobs.department,
                experience: jobs.experience,
                employment: jobs.employment,
                idealCandidate: jobs.idealCandidate,
                ownerId: jobs.ownerId,
                reviewerId: jobs.reviewerId,
                stages: jobs.stages,
                planId: jobs.planId,
                revision: jobs.revision,
                description: jobs.description,
                closed: jobs.closed,
                examId: jobs.examId,
              })
              .from(jobs)
              .where(owned)
              .orderBy(desc(jobs.createdAt))
          ).map((j) => ({ ...j, createdAt: j.createdAt.toISOString() })),
          people: await tx
            .select({
              id: people.id,
              name: people.name,
              email: people.email,
              position: people.position,
              screeningScore: people.screeningScore,
              memo: people.memo,
              hasProfile: sql<boolean>`${people.profile} is not null`,
              jobId: people.jobId,
              stage: people.stage,
              revision: people.revision,
              inviteId: people.inviteId,
            })
            .from(people)
            .innerJoin(jobs, eq(jobs.id, people.jobId))
            .where(owned)
            .orderBy(desc(people.createdAt), people.name),
          events: history.map((e) => ({ ...e, at: e.at.toISOString() })),
          exams: await tx
            .select({ id: exams.id, name: exams.name, endsOn: exams.endsOn })
            .from(exams)
            .where(eq(exams.organizationId, org))
            .orderBy(desc(exams.endsOn)),
          invites: await tx
            .select({
              id: invites.id,
              name: invites.applicantName,
              examId: invites.examId,
              state: invites.state,
            })
            .from(invites)
            .innerJoin(exams, eq(exams.id, invites.examId))
            .where(eq(exams.organizationId, org)),
        };
      },
      { isolationLevel: 'repeatable read' },
    );
  }

  @Post()
  async save(
    @User() user: CurrentUser,
    @Param('org', id) org: string,
    @Body({ schema: hiringActionSchema }) action: HiringAction,
  ) {
    try {
      return await this.db.transaction(async (tx) => {
        await authorize(tx, user.id, org);
        return apply(tx, org, user.id, action);
      });
    } catch (error) {
      const conflict = z.object({
        cause: z.object({ code: z.literal('23505') }),
      });
      if (conflict.safeParse(error).success) throw new ConflictException();
      throw error;
    }
  }
}

async function apply(tx: Tx, org: string, authorId: string, a: HiringAction) {
  const owned = eq(jobs.organizationId, org);
  if ((a.type === 'open' || a.type === 'connect') && a.examId) {
    const [exam] = await tx
      .select({ id: exams.id })
      .from(exams)
      .where(and(eq(exams.organizationId, org), eq(exams.id, a.examId)));
    if (!exam) throw new NotFoundException();
  }
  if (a.type === 'open' || a.type === 'edit') {
    for (const member of new Set([a.ownerId, a.reviewerId]))
      if (member) await authorize(tx, member, org);
  }
  if (a.type === 'open') {
    if (a.examId && !a.stages.includes('AI 평가'))
      throw new ConflictException();
    const [job] = await tx
      .insert(jobs)
      .values({
        organizationId: org,
        idealCandidate: a.idealCandidate,
        ownerId: a.ownerId ?? authorId,
        reviewerId: a.reviewerId,
        stages: a.stages,
        title: a.title,
        intake: a.intake,
        department: a.department,
        experience: a.experience,
        employment: a.employment,
        description: a.description,
        examId: a.examId,
      })
      .returning({ id: jobs.id });
    return job;
  }
  if (a.type === 'update') {
    // 초대할 때와 같이 공고를 먼저 잠근다. 순서가 다르면 서로 기다리다 한쪽이 실패한다.
    await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          owned,
          inArray(
            jobs.id,
            tx
              .select({ id: people.jobId })
              .from(people)
              .where(eq(people.id, a.personId)),
          ),
        ),
      )
      .for('update');
    const [p] = await tx
      .select({
        ownerId: jobs.ownerId,
        stage: people.stage,
        stages: jobs.stages,
        jobId: jobs.id,
        closed: jobs.closed,
        examId: jobs.examId,
        inviteId: people.inviteId,
      })
      .from(people)
      .innerJoin(jobs, eq(people.jobId, jobs.id))
      .where(and(owned, eq(people.id, a.personId)))
      .for('update');
    if (!p) throw new NotFoundException();
    await requireManager(tx, org, authorId, p.ownerId);
    if (p.closed || !p.stages.includes(a.stage)) throw new ConflictException();
    const changes: string[] = [];
    if (a.inviteId !== p.inviteId) {
      if (
        (
          await tx
            .select({ id: hiringEntries.personId })
            .from(hiringEntries)
            .where(eq(hiringEntries.personId, a.personId))
        ).length
      )
        throw new ConflictException();
      if (
        enabled(org) &&
        (
          await tx
            .select({ id: trials.personId })
            .from(trials)
            .where(eq(trials.personId, a.personId))
        ).length
      )
        throw new ConflictException();
      if (!a.inviteId || !p.examId || p.inviteId) throw new ConflictException();
      const [match] = await tx
        .select({ name: invites.applicantName })
        .from(invites)
        .where(and(eq(invites.id, a.inviteId), eq(invites.examId, p.examId)));
      if (!match) throw new NotFoundException();
      changes.push('응시자 연결 · ' + match.name);
    }
    if (p.stage !== a.stage) changes.push(p.stage + ' → ' + a.stage);
    if (a.note) changes.push(a.note);
    if (!changes.length) throw new ConflictException();
    const [updated] = await tx
      .update(people)
      .set({ stage: a.stage, inviteId: a.inviteId, revision: a.revision + 1 })
      .where(
        and(
          eq(people.id, a.personId),
          eq(people.jobId, p.jobId),
          eq(people.revision, a.revision),
        ),
      )
      .returning({ id: people.id });
    if (!updated) throw new ConflictException();
    await tx
      .insert(events)
      .values({ personId: a.personId, authorId, message: changes.join('\n') });
    return { id: p.jobId };
  }
  const condition = and(owned, eq(jobs.id, a.jobId));
  const [job] = await tx
    .select({
      id: jobs.id,
      ownerId: jobs.ownerId,
      closed: jobs.closed,
      examId: jobs.examId,
      planId: jobs.planId,
      stages: jobs.stages,
    })
    .from(jobs)
    .where(condition)
    .for('update');
  if (!job) throw new NotFoundException();
  await requireManager(tx, org, authorId, job.ownerId);
  if (a.type === 'close') {
    await tx.update(jobs).set({ closed: a.closed }).where(condition);
  } else if (job.closed) throw new ConflictException();
  else if (a.type === 'round' || a.type === 'assign' || a.type === 'batch')
    return saveRound(tx, job, authorId, a);
  else if (a.type === 'trial') {
    if (
      !enabled(org) ||
      job.examId !== sampleExam ||
      !job.stages.includes('AI 평가')
    )
      throw new NotFoundException();
    const selected = await tx
      .update(people)
      .set({ stage: 'AI 평가', revision: sql`${people.revision}+1` })
      .where(
        and(
          eq(people.jobId, job.id),
          eq(people.stage, '서류'),
          isNull(people.inviteId),
          inArray(people.id, a.personIds),
        ),
      )
      .returning({ personId: people.id });
    if (selected.length !== a.personIds.length) throw new ConflictException();
    await tx.insert(trials).values(selected);
    await tx.insert(events).values(
      selected.map((row) => ({
        ...row,
        authorId,
        message: '서류 합격 · AI 활용평가 링크 전달 (테스트 메일함)',
      })),
    );
  } else if (a.type === 'invite') {
    await invite(tx, authorId, job, a.personIds);
  } else if (a.type === 'edit') {
    if (
      !a.stages.includes('AI 평가') &&
      (job.examId ||
        job.planId ||
        (
          await tx
            .select({ id: hiringRounds.id })
            .from(hiringRounds)
            .where(eq(hiringRounds.jobId, job.id))
            .limit(1)
        ).length)
    )
      throw new ConflictException();
    const used = await tx
      .selectDistinct({ stage: people.stage })
      .from(people)
      .where(eq(people.jobId, a.jobId));
    if (used.some((p) => !a.stages.includes(p.stage)))
      throw new ConflictException();
    const [changed] = await tx
      .update(jobs)
      .set({
        title: a.title,
        intake: a.intake,
        department: a.department,
        experience: a.experience,
        employment: a.employment,
        description: a.description,
        idealCandidate: a.idealCandidate,
        stages: a.stages,
        ownerId: a.ownerId ?? authorId,
        reviewerId: a.reviewerId,
        revision: a.revision + 1,
      })
      .where(
        and(
          condition,
          eq(jobs.title, a.previousTitle),
          eq(jobs.revision, a.revision),
          eq(jobs.description, a.previousDescription),
        ),
      )
      .returning({ id: jobs.id });
    if (!changed) throw new ConflictException();
  } else if (a.type === 'connect') {
    if (job.examId || job.planId || !job.stages.includes('AI 평가'))
      throw new ConflictException();
    await tx.update(jobs).set({ examId: a.examId }).where(condition);
  } else if (a.type === 'add') {
    const [person] = await tx
      .insert(people)
      .values({
        jobId: a.jobId,
        name: a.name,
        email: a.email,
        applicationText: a.applicationText || null,
        stage: job.stages[0],
      })
      .returning({ id: people.id });
    await tx.insert(events).values({
      personId: person.id,
      authorId,
      message: '지원자 등록 · ' + job.stages[0],
    });
  } else {
    if (!job.examId) throw new ConflictException();
    const rows = await tx
      .select({ inviteId: invites.id, name: invites.applicantName })
      .from(invites)
      .leftJoin(people, eq(people.inviteId, invites.id))
      .where(and(eq(invites.examId, job.examId), isNull(people.id)));
    for (let i = 0; i < rows.length; i += 500) {
      const added = await tx
        .insert(people)
        .values(
          rows.slice(i, i + 500).map((row) => ({
            ...row,
            jobId: a.jobId,
            stage: 'AI 평가' as const,
          })),
        )
        .returning({ id: people.id });
      await tx.insert(events).values(
        added.map((p) => ({
          personId: p.id,
          authorId,
          message: '평가 응시자 가져오기 · AI 평가',
        })),
      );
    }
  }
  return { id: job.id };
}

interface InvitingJob {
  readonly id: string;
  readonly examId: string | null;
  readonly stages: readonly string[];
}

/** 고른 지원자마다 응시 링크를 만들고 AI 평가 단계로 옮긴다. 한 명이라도 초대할 수 없으면 모두 취소한다. */
async function invite(
  tx: Tx,
  authorId: string,
  job: InvitingJob,
  personIds: readonly string[],
): Promise<void> {
  if (!job.examId || !job.stages.includes('AI 평가')) {
    throw new ConflictException();
  }
  const [exam] = await tx
    .select({
      hasEnded,
      invited: sql<number>`(select count(*)::int from ${invites} where ${invites.examId} = ${job.examId})`,
    })
    .from(exams)
    .where(eq(exams.id, job.examId));
  if (
    !exam ||
    exam.hasEnded ||
    exam.invited + personIds.length > MAX_EXAM_INVITES
  ) {
    throw new ConflictException();
  }
  const selected = await tx
    .select({ id: people.id, name: people.name, stage: people.stage })
    .from(people)
    .where(
      and(
        eq(people.jobId, job.id),
        isNull(people.inviteId),
        inArray(people.stage, [...listInvitableStages(job.stages)]),
        inArray(people.id, [...personIds]),
      ),
    )
    .for('update');
  if (selected.length !== personIds.length) {
    throw new ConflictException();
  }
  const { examId } = job;
  const rows = selected.map((person) => ({
    person,
    invite: {
      id: randomUUID(),
      examId,
      applicantName: person.name,
      token: createInviteToken(),
    },
  }));
  await tx.insert(invites).values(rows.map((row) => row.invite));
  const pairs = sql.join(
    rows.map((row) => sql`(${row.person.id}::uuid, ${row.invite.id}::uuid)`),
    sql`, `,
  );
  await tx
    .update(people)
    .set({
      stage: 'AI 평가',
      inviteId: sql`pair.invite_id`,
      revision: sql`${people.revision} + 1`,
    })
    .from(sql`(values ${pairs}) as pair(person_id, invite_id)`)
    .where(sql`${people.id} = pair.person_id`);
  await tx.insert(events).values(
    selected.map((person) => ({
      personId: person.id,
      authorId,
      message:
        person.stage === 'AI 평가'
          ? '응시 링크 생성'
          : person.stage + ' → AI 평가 · 응시 링크 생성',
    })),
  );
}

const trialBody = z
  .object({ token: z.uuid(), action: z.enum(['read', 'start']) })
  .or(
    z.object({
      token: z.uuid(),
      action: z.literal('submit'),
      prompt: z.string().trim().min(1).max(1500),
      total: z.int().min(0).max(99999999),
    }),
  );

@Controller('hiring-trial')
export class HiringTrialController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}
  @Post()
  @Header('Cache-Control', 'no-store')
  async run(@Body({ schema: trialBody }) body: z.infer<typeof trialBody>) {
    if (!enabled(sampleOrg)) throw new NotFoundException();
    return this.db.transaction(async (tx) => {
      const key = eq(trials.token, body.token);
      const [row] = await tx
        .select({
          title: jobs.title,
          started: trials.startedAt,
          submitted: trials.submittedAt,
        })
        .from(trials)
        .innerJoin(people, eq(people.id, trials.personId))
        .innerJoin(jobs, eq(jobs.id, people.jobId))
        .where(
          and(
            key,
            eq(jobs.organizationId, sampleOrg),
            eq(jobs.examId, sampleExam),
            eq(jobs.closed, false),
            eq(people.stage, 'AI 평가'),
            isNull(people.inviteId),
          ),
        )
        .for('update');
      if (!row) throw new NotFoundException();
      if (body.action === 'submit') {
        if (!row.started || row.submitted) throw new ConflictException();
        await tx
          .update(trials)
          .set({
            submittedAt: new Date(),
            prompt: body.prompt,
            total: body.total,
          })
          .where(key);
      } else if (body.action === 'start' && !row.started) {
        await tx.update(trials).set({ startedAt: new Date() }).where(key);
      }
      return {
        title: row.title,
        started: !!row.started || body.action === 'start',
        submitted: !!row.submitted || body.action === 'submit',
      };
    });
  }
}
