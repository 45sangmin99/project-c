import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AdminProblem,
  type AdminProblems,
  type AdminProblemSummary,
  listReviewPlaces,
  problemContentSchema,
  type ReturnProblem,
  type ReviewNote,
} from '@project-c/contracts';
import {
  adminLogs,
  authoredProblems,
  type Database,
  identityUsers,
} from '@project-c/database';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { OperatorAccess } from './operator-access.js';
import { catalogEnabled, freezeProblem } from '../catalog/freeze-problem.js';
import { type ReviewRow, toReviewSummary } from './review-summary.js';

const MAX_WAITING = 200;
const MAX_DECIDED = 30;

const summaryColumns = {
  id: authoredProblems.id,
  title: sql<string>`${authoredProblems.content} ->> 'title'`,
  authorName: identityUsers.name,
  state: authoredProblems.state,
  requestedAt: authoredProblems.requestedAt,
  decidedAt: authoredProblems.decidedAt,
};

@Injectable()
export class ProblemReviewsService {
  constructor(private readonly access: OperatorAccess) {}
  private get db(): Database {
    return this.access.database;
  }

  async findProblems(): Promise<AdminProblems> {
    const [waiting, decided] = await Promise.all([
      this.db
        .select(summaryColumns)
        .from(authoredProblems)
        .innerJoin(
          identityUsers,
          eq(identityUsers.id, authoredProblems.authorId),
        )
        .where(eq(authoredProblems.state, 'waiting'))
        .orderBy(asc(authoredProblems.requestedAt), asc(authoredProblems.id))
        .limit(MAX_WAITING),
      this.db
        .select(summaryColumns)
        .from(authoredProblems)
        .innerJoin(
          identityUsers,
          eq(identityUsers.id, authoredProblems.authorId),
        )
        .where(inArray(authoredProblems.state, ['returned', 'approved']))
        .orderBy(desc(authoredProblems.decidedAt), asc(authoredProblems.id))
        .limit(MAX_DECIDED),
    ]);
    return {
      waiting: waiting.map(toAuthoredSummary),
      decided: decided.map(toAuthoredSummary),
    };
  }

  async findProblem(problemId: string): Promise<AdminProblem> {
    const [row] = await this.db
      .select({
        ...summaryColumns,
        content: authoredProblems.content,
        notes: authoredProblems.notes,
      })
      .from(authoredProblems)
      .innerJoin(identityUsers, eq(identityUsers.id, authoredProblems.authorId))
      .where(
        and(
          eq(authoredProblems.id, problemId),
          ne(authoredProblems.state, 'draft'),
        ),
      );
    if (!row) {
      throw new NotFoundException('없는 문제입니다.');
    }
    return {
      ...toAuthoredSummary(row),
      content: problemContentSchema.parse(row.content),
      notes: [...row.notes],
    };
  }

  async approve(
    adminId: string,
    problemId: string,
    requestedAt: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const approved = await tx
        .update(authoredProblems)
        .set({ state: 'approved', decidedAt: new Date() })
        .where(isSameRequest(problemId, requestedAt))
        .returning({ id: authoredProblems.id });
      if (!approved.length && catalogEnabled()) {
        const [already] = await tx
          .select({ id: authoredProblems.id })
          .from(authoredProblems)
          .where(
            and(
              eq(authoredProblems.id, problemId),
              eq(authoredProblems.state, 'approved'),
              eq(authoredProblems.requestedAt, new Date(requestedAt)),
            ),
          );
        if (already) return;
      }
      requireDecided(approved);
      if (!this.access.isTest && catalogEnabled())
        await freezeProblem(tx, problemId);
      await tx.insert(adminLogs).values({
        adminId,
        action: 'problem-approved',
        targetId: problemId,
      });
    });
  }

  async returnToAuthor(
    adminId: string,
    problemId: string,
    { requestedAt, notes }: ReturnProblem,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // 신청한 동안에는 내용이 잠겨 있어, 여기서 읽은 내용이 관리자가 본 내용이다.
      const [row] = await tx
        .select({ content: authoredProblems.content })
        .from(authoredProblems)
        .where(isSameRequest(problemId, requestedAt));
      if (!row) {
        throw createConflict();
      }
      const saved = toReviewNotes(row.content, notes);
      const returned = await tx
        .update(authoredProblems)
        .set({ state: 'returned', decidedAt: new Date(), notes: saved })
        .where(isSameRequest(problemId, requestedAt))
        .returning({ id: authoredProblems.id });
      requireDecided(returned);
      await tx.insert(adminLogs).values({
        adminId,
        action: 'problem-returned',
        targetId: problemId,
        detail: { notes: saved },
      });
    });
  }
}

/** 화면에서 본 신청이 아직 처리되지 않았는지 */
function isSameRequest(problemId: string, requestedAt: string) {
  return and(
    eq(authoredProblems.id, problemId),
    eq(authoredProblems.state, 'waiting'),
    eq(authoredProblems.requestedAt, new Date(requestedAt)),
  );
}

function requireDecided(rows: readonly unknown[]): void {
  if (rows.length === 0) {
    throw createConflict();
  }
}

function createConflict(): ConflictException {
  return new ConflictException('이미 처리했거나 신청이 바뀐 문제입니다.');
}

/** 돌려보낼 때의 원고를 함께 남긴다. 출제자가 고친 뒤에도 무엇을 보고 적었는지 알 수 있다. */
function toReviewNotes(
  content: unknown,
  notes: ReturnProblem['notes'],
): ReviewNote[] {
  const places = listReviewPlaces(problemContentSchema.parse(content));
  return notes.map(({ place, ask }) => {
    const found = places.find((candidate) => candidate.place === place);
    if (!found) {
      throw new BadRequestException('이 문제에 없는 항목입니다.');
    }
    return { place, label: found.label, text: found.text, ask };
  });
}

function toAuthoredSummary({
  authorName,
  ...row
}: ReviewRow & { readonly authorName: string }): AdminProblemSummary {
  return { ...toReviewSummary(row), authorName };
}
