import { examReportSchema } from '@project-c/contracts';
import { Inject, Injectable } from '@nestjs/common';
import type { CompanyExams, ExamApplicantRecord } from '@project-c/contracts';
import {
  type Database,
  examInvites,
  examReports,
  exams,
  memberships,
  openings,
  organizations,
} from '@project-c/database';
import { and, isNull, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { today } from './korean-date.js';

const MAX_EXAMS = 200;
const MAX_APPLICANTS = 5000;

@Injectable()
export class CompanyExamsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** 이 회원이 속한 기업의 시험만 돌려준다. 속한 기업이 없으면 모두 빈 목록이다. */
  async findExams(userId: string): Promise<CompanyExams> {
    const joined = await this.db
      .select({ id: organizations.id, name: organizations.name })
      .from(memberships)
      .innerJoin(
        organizations,
        eq(organizations.id, memberships.organizationId),
      )
      .where(eq(memberships.userId, userId))
      .orderBy(asc(organizations.name));
    const [{ today: date }] = await this.db
      .execute<{ today: string }>(sql`select ${today} as today`)
      .then(({ rows }) => rows);
    if (joined.length === 0) {
      return { organizations: [], exams: [], today: date };
    }
    const found = await this.db
      .select({
        id: exams.id,
        name: exams.name,
        problemId: exams.problemId,
        problemTitle: exams.problemTitle,
        timeLimitMinutes: exams.timeLimitMinutes,
        isProctored: exams.isProctored,
        startsOn: exams.startsOn,
        endsOn: exams.endsOn,
        weights: exams.weights,
        opening: {
          id: openings.id,
          organizationId: openings.organizationId,
          title: openings.title,
        },
      })
      .from(exams)
      .leftJoin(openings, eq(openings.examId, exams.id))
      .where(
        inArray(
          exams.organizationId,
          joined.map(({ id }) => id),
        ),
      )
      .orderBy(desc(exams.startsOn), asc(exams.id))
      .limit(MAX_EXAMS);
    const applicants = await this.findApplicants(found.map(({ id }) => id));
    return {
      organizations: joined,
      exams: found.map((exam) => ({
        ...exam,
        applicants: applicants.get(exam.id) ?? [],
      })),
      today: date,
    };
  }

  private async findApplicants(
    examIds: readonly string[],
  ): Promise<ReadonlyMap<string, ExamApplicantRecord[]>> {
    const byExam = new Map<string, ExamApplicantRecord[]>();
    if (examIds.length === 0) {
      return byExam;
    }
    const rows = await this.db
      .select({
        id: examInvites.id,
        evidence: examReports.evidence,
        examId: examInvites.examId,
        name: examInvites.applicantName,
        inviteToken: examInvites.token,
        state: examInvites.state,
        hasWithdrawn: sql<boolean>`${examInvites.withdrawnAt} is not null`,
        finishedOn: sql<
          string | null
        >`to_char(${examInvites.finishedAt} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`,
        usedMinutes: sql<
          number | null
        >`round(extract(epoch from ${examInvites.finishedAt} - ${examInvites.startedAt}) / 60)::int`,
      })
      .from(examInvites)
      .leftJoin(
        examReports,
        and(
          eq(examReports.inviteId, examInvites.id),
          eq(examInvites.state, 'completed'),
          isNull(examInvites.withdrawnAt),
        ),
      )
      .where(inArray(examInvites.examId, [...examIds]))
      .orderBy(asc(examInvites.applicantName), asc(examInvites.id))
      .limit(MAX_APPLICANTS);
    for (const { examId, evidence, ...applicant } of rows) {
      const applicants = byExam.get(examId) ?? [];
      applicants.push(
        evidence
          ? { ...applicant, report: examReportSchema.parse(evidence) }
          : applicant,
      );
      byExam.set(examId, applicants);
    }
    return byExam;
  }
}
