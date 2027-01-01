import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RECORD_RETENTION_DAYS,
  assessmentSchema,
  attemptSchema,
  scoreAssessment,
  type Assessment,
  type AssessmentData,
  type ReviewAssessment,
  type SaveAssessment,
} from '@project-c/contracts';
import {
  type Database,
  createInviteToken,
  assessmentPlans as plans,
  openings,
  assessmentReviews as reviews,
  assessmentRuns as runs,
  examInvites,
  exams,
  memberships,
} from '@project-c/database';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { today } from './korean-date.js';

@Injectable()
export class AssessmentsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async save(
    userId: string,
    { organizationId, assessment: input, revision, openingId }: SaveAssessment,
  ): Promise<{ id: string }> {
    return this.db.transaction(async (tx) => {
      const [membership] = await tx
        .select({ today })
        .from(memberships)
        .where(
          and(
            eq(memberships.organizationId, organizationId),
            eq(memberships.userId, userId),
          ),
        )
        .for('share');
      if (!membership) {
        throw new NotFoundException();
      }
      const publishing = input.status === 'open';
      if (publishing && input.deadline < membership.today) {
        throw new BadRequestException('마감일이 지났습니다.');
      }
      const id = input.id;
      // 공고와 초안을 같은 트랜잭션에서 잠가 동시 생성과 타 기업 연결을 막는다.
      const [opening] = await tx
        .select({
          id: openings.id,
          planId: openings.planId,
          examId: openings.examId,
          closed: openings.closed,
          stages: openings.stages,
        })
        .from(openings)
        .where(
          and(
            eq(openings.organizationId, organizationId),
            openingId ? eq(openings.id, openingId) : eq(openings.planId, id),
          ),
        )
        .for('update');
      if (openingId && !opening) throw new NotFoundException();
      if (
        opening &&
        (opening.closed ||
          opening.examId ||
          !opening.stages.includes('AI 평가') ||
          (opening.planId !== id &&
            (opening.planId !== null || revision !== 0)))
      )
        throw new ConflictException();
      if (publishing && !opening && input.applicants.length === 0) {
        throw new BadRequestException('지원자를 한 명 이상 입력해 주세요.');
      }
      const now = new Date();
      const assessment: Assessment = { ...input, updatedAt: now.toISOString() };
      if (publishing) {
        delete assessment.unselectedProblems;
        assessment.applicants = input.applicants.map(({ name }) => ({
          id: randomUUID(),
          name,
        }));
      }
      // 발행본은 갱신하지 않는다. 두 탭에서 동시에 발행해도 먼저 저장한 한 건만 성공한다.
      const fields = {
        definition: assessment,
        updatedAt: now,
        revision: revision + 1,
      };
      const saved =
        revision === 0
          ? await tx
              .insert(plans)
              .values({ id, organizationId, authorId: userId, ...fields })
              .onConflictDoNothing()
              .returning({ id: plans.id })
          : await tx
              .update(plans)
              .set(fields)
              .where(
                and(
                  eq(plans.id, id),
                  eq(plans.organizationId, organizationId),
                  eq(plans.revision, revision),
                  isNull(plans.examId),
                ),
              )
              .returning({ id: plans.id });
      if (!saved.length) {
        throw new ConflictException('이미 발행됐거나 변경된 평가입니다.');
      }
      if (publishing) {
        await tx.insert(exams).values({
          id,
          organizationId,
          name: assessment.title,
          problemId: 'assessment-' + id,
          problemTitle: assessment.problems
            .map((problem) => problem.title)
            .join(' · '),
          timeLimitMinutes: assessment.timeLimitMinutes,
          isProctored: assessment.isProctored ?? false,
          startsOn: membership.today,
          endsOn: assessment.deadline,
          weights: assessment.weights,
          retentionDays: RECORD_RETENTION_DAYS,
        });
        if (assessment.applicants.length > 0) {
          await tx.insert(examInvites).values(
            assessment.applicants.map((person) => ({
              id: person.id,
              examId: id,
              applicantName: person.name,
              token: createInviteToken(),
            })),
          );
        }
        await tx
          .update(plans)
          .set({ examId: id })
          .where(
            and(eq(plans.id, id), eq(plans.organizationId, organizationId)),
          );
      }
      if (opening) {
        await tx
          .update(openings)
          .set({ planId: id, examId: publishing ? id : null })
          .where(
            and(
              eq(openings.id, opening.id),
              eq(openings.organizationId, organizationId),
            ),
          );
      }
      return { id };
    });
  }

  async read(
    userId: string,
    examId?: string,
    inviteId?: string,
  ): Promise<AssessmentData> {
    const result: AssessmentData = {
      assessments: [],
      attempts: [],
      reviews: [],
      invites: {},
      owners: {},
      revisions: {},
      withdrawn: [],
    };
    const rows = await this.db
      .select({
        id: plans.id,
        organizationId: plans.organizationId,
        revision: plans.revision,
        definition: plans.definition,
      })
      .from(plans)
      .innerJoin(
        memberships,
        eq(plans.organizationId, memberships.organizationId),
      )
      .where(
        and(
          eq(memberships.userId, userId),
          examId ? eq(plans.id, examId) : undefined,
        ),
      )
      .orderBy(desc(plans.updatedAt), desc(plans.id))
      .limit(200);
    if (examId && !rows.length) {
      throw new NotFoundException();
    }
    const byId = new Map<string, Assessment>();
    for (const row of rows) {
      const assessment = assessmentSchema.parse(row.definition);
      if (inviteId) {
        assessment.applicants = assessment.applicants.filter(
          (p) => p.id === inviteId,
        );
      }
      if (!examId) {
        // 목록에는 원본 파일, 숨은 조건, 수정 중인 다른 문제를 내려보내지 않는다.
        delete assessment.unselectedProblems;
        assessment.problems = assessment.problems.map(
          ({ checks: _checks, ...problem }) => ({
            ...problem,
            resources: [],
            hiddenConditions: [],
          }),
        );
      }
      byId.set(row.id, assessment);
      result.assessments.push(assessment);
      result.owners[row.id] = row.organizationId;
      result.revisions[row.id] = row.revision;
    }
    if (!rows.length) {
      return result;
    }
    const participants = await this.db
      .select({
        id: examInvites.id,
        examId: examInvites.examId,
        name: examInvites.applicantName,
        token: examInvites.token,
        startedAt: examInvites.startedAt,
        finishedAt: examInvites.finishedAt,
        withdrawnAt: examInvites.withdrawnAt,
        revision: runs.revision,
        results: runs.results,
        // 비교 화면에는 제출한 지원자의 풀이 방식에 필요한 발화만 전달한다.
        traces: inviteId
          ? runs.traces
          : examId
            ? sql<unknown>`case when ${examInvites.finishedAt} is not null then
                jsonb_path_query_array(${runs.traces}, '$[*] ? (@.actor == "applicant")') else '[]'::jsonb end`
            : sql<unknown>`'[]'::jsonb`,
      })
      .from(examInvites)
      .leftJoin(runs, eq(examInvites.id, runs.inviteId))
      .where(
        and(
          inArray(examInvites.examId, Array.from(byId.keys())),
          inviteId ? eq(examInvites.id, inviteId) : undefined,
        ),
      )
      .orderBy(examInvites.createdAt, examInvites.id);
    if (inviteId && participants.length === 0) {
      throw new NotFoundException();
    }
    // 채용 공고에서는 발행한 뒤에도 초대한다. 발행본은 고치지 않으므로 나중에 초대한 지원자를 여기서 더한다.
    const published = new Set(
      result.assessments.flatMap(({ applicants }) =>
        applicants.map(({ id }) => id),
      ),
    );
    for (const row of participants) {
      if (!published.has(row.id)) {
        byId.get(row.examId)?.applicants.push({ id: row.id, name: row.name });
      }
      if (row.withdrawnAt) {
        result.withdrawn.push(row.id);
        continue;
      }
      if (!inviteId && !row.startedAt) {
        result.invites[row.id] = row.token;
      }
      const assessment = byId.get(row.examId);
      if (!assessment || !row.startedAt || row.revision === null) {
        continue;
      }
      const results = attemptSchema.shape.results.parse(row.results);
      const status = row.finishedAt
        ? scoreAssessment(assessment, results).pending
          ? 'pending'
          : 'completed'
        : 'in-progress';
      result.attempts.push({
        id: row.id,
        applicantId: row.id,
        assessmentId: row.examId,
        assessmentVersion: assessment.version,
        startedAt: row.startedAt.toISOString(),
        submittedAt: row.finishedAt?.toISOString() ?? null,
        status,
        traces: inviteId
          ? attemptSchema.shape.traces.parse(row.traces)
          : examId
            ? attemptSchema.shape.traces.parse(row.traces).map((trace) => ({
                ...trace,
                input: trace.type === 'prompt' ? trace.input.slice(0, 161) : '',
                output: ['submission', 'answer'].includes(trace.type)
                  ? trace.output.slice(0, 161)
                  : '',
              }))
            : [],
        results,
      });
      result.revisions[row.id] = row.revision;
    }
    if (inviteId) {
      const history = await this.db
        .select({
          updatedAt: reviews.reviewedAt,
          results: reviews.previousResults,
        })
        .from(reviews)
        .where(eq(reviews.inviteId, inviteId))
        .orderBy(desc(reviews.reviewedAt))
        .limit(200);
      result.reviews = history.map((item) => ({
        attemptId: inviteId,
        updatedAt: item.updatedAt.toISOString(),
        results: attemptSchema.shape.results.parse(item.results),
      }));
    }
    return result;
  }

  async review(
    userId: string,
    examId: string,
    inviteId: string,
    input: ReviewAssessment,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          definition: plans.definition,
          results: runs.results,
          traces: runs.traces,
        })
        .from(runs)
        .innerJoin(examInvites, eq(runs.inviteId, examInvites.id))
        .innerJoin(plans, eq(plans.examId, examInvites.examId))
        .innerJoin(
          memberships,
          eq(plans.organizationId, memberships.organizationId),
        )
        .where(
          and(
            eq(memberships.userId, userId),
            eq(plans.id, examId),
            eq(runs.inviteId, inviteId),
            eq(examInvites.state, 'completed'),
          ),
        )
        .for('update', { of: runs });
      if (!row) {
        throw new NotFoundException();
      }
      const old = attemptSchema.shape.results.parse(row.results);
      const result = input.result;
      const problem = assessmentSchema
        .parse(row.definition)
        .problems.find((p) =>
          p.criteria.some((c) => c.id === result.criterionId),
        );
      const traces = attemptSchema.shape.traces.parse(row.traces);
      if (
        !problem ||
        !old.some((item) => item.criterionId === result.criterionId) ||
        !result.traceIds.every((id) =>
          traces.some(
            (trace) => trace.id === id && trace.problemId === problem.id,
          ),
        )
      ) {
        throw new BadRequestException(
          '평가 항목과 연결한 기록을 확인해 주세요.',
        );
      }
      const updated = await tx
        .update(runs)
        .set({
          results: old.map((item) =>
            item.criterionId === result.criterionId ? result : item,
          ),
          revision: input.revision + 1,
        })
        .where(
          and(
            eq(runs.inviteId, inviteId),
            eq(runs.revision, input.revision),
            inArray(
              runs.inviteId,
              tx
                .select({ id: examInvites.id })
                .from(examInvites)
                .innerJoin(exams, eq(exams.id, examInvites.examId))
                .innerJoin(
                  memberships,
                  eq(memberships.organizationId, exams.organizationId),
                )
                .where(
                  and(eq(memberships.userId, userId), eq(exams.id, examId)),
                ),
            ),
          ),
        )
        .returning({ id: runs.inviteId });
      if (!updated.length) {
        throw new ConflictException(
          '다른 검토가 반영됐습니다. 새로고침해 주세요.',
        );
      }
      await tx
        .insert(reviews)
        .values({ reviewerId: userId, inviteId, previousResults: old });
    });
  }
}
