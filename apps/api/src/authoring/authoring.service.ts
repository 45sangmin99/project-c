import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AuthoredProblemRecord,
  type AuthoredProblems,
  canRequestPublish,
  type Created,
  type ProblemContentRecord,
  problemContentSchema,
} from '@project-c/contracts';
import { authoredProblems, type Database } from '@project-c/database';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import {
  catalogEnabled,
  checkedAttachments,
} from '../catalog/freeze-problem.js';

/** 한 사람이 만들 수 있는 문제. 저장 공간을 함부로 쓰지 못하게 막는다. */
const MAX_PROBLEMS = 100;

const columns = {
  id: authoredProblems.id,
  state: authoredProblems.state,
  content: authoredProblems.content,
  notes: authoredProblems.notes,
  requestedAt: authoredProblems.requestedAt,
  decidedAt: authoredProblems.decidedAt,
  savedAt: authoredProblems.savedAt,
};

/** 출제자는 자기 문제만 보고 고친다. 다른 사람의 문제는 있는지도 알리지 않는다. */
@Injectable()
export class AuthoringService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findProblems(authorId: string): Promise<AuthoredProblems> {
    const rows = await this.db
      .select(columns)
      .from(authoredProblems)
      .where(eq(authoredProblems.authorId, authorId))
      .orderBy(desc(authoredProblems.savedAt), desc(authoredProblems.id))
      .limit(MAX_PROBLEMS);
    return { problems: rows.map(toRecord) };
  }

  async findProblem(
    authorId: string,
    problemId: string,
  ): Promise<AuthoredProblemRecord> {
    const [row] = await this.db
      .select(columns)
      .from(authoredProblems)
      .where(isOwn(authorId, problemId));
    if (!row) {
      throw createNotFound();
    }
    return toRecord(row);
  }

  async createProblem(
    authorId: string,
    content: ProblemContentRecord,
  ): Promise<Created> {
    if (catalogEnabled())
      await checkedAttachments(this.db, authorId, content, false);
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(authoredProblems)
      .where(eq(authoredProblems.authorId, authorId));
    if (total >= MAX_PROBLEMS) {
      throw new ConflictException(
        `문제는 ${MAX_PROBLEMS}개까지 만들 수 있습니다.`,
      );
    }
    const [{ id }] = await this.db
      .insert(authoredProblems)
      .values({ authorId, content, savedAt: new Date() })
      .returning({ id: authoredProblems.id });
    return { id };
  }

  async saveContent(
    authorId: string,
    problemId: string,
    content: ProblemContentRecord,
  ): Promise<void> {
    if (catalogEnabled())
      await checkedAttachments(this.db, authorId, content, false);
    const saved = await this.db
      .update(authoredProblems)
      .set({ content, savedAt: new Date() })
      .where(isEditable(authorId, problemId))
      .returning({ id: authoredProblems.id });
    if (saved.length === 0) {
      await this.explainLocked(authorId, problemId);
    }
  }

  async requestPublish(
    authorId: string,
    problemId: string,
    content: ProblemContentRecord,
  ): Promise<void> {
    if (!canRequestPublish(content)) {
      throw new BadRequestException(
        '빠진 항목이나 넓은 관련 주제가 있어 공개를 신청할 수 없습니다.',
      );
    }
    if (catalogEnabled())
      await checkedAttachments(this.db, authorId, content, true);
    const now = new Date();
    const requested = await this.db
      .update(authoredProblems)
      .set({ content, state: 'waiting', savedAt: now, requestedAt: now })
      .where(isEditable(authorId, problemId))
      .returning({ id: authoredProblems.id });
    if (requested.length === 0) {
      await this.explainLocked(authorId, problemId);
    }
  }

  async deleteProblem(authorId: string, problemId: string): Promise<void> {
    const deleted = await this.db
      .delete(authoredProblems)
      .where(isEditable(authorId, problemId))
      .returning({ id: authoredProblems.id });
    if (deleted.length === 0) {
      await this.explainLocked(authorId, problemId);
    }
  }

  /** 고치지 못한 이유를 나눈다. 내 문제가 아니면 404, 잠겼으면 409다. */
  private async explainLocked(
    authorId: string,
    problemId: string,
  ): Promise<never> {
    await this.findProblem(authorId, problemId);
    throw new ConflictException(
      '승인을 기다리거나 승인된 문제는 바꿀 수 없습니다.',
    );
  }
}

function isOwn(authorId: string, problemId: string) {
  return and(
    eq(authoredProblems.id, problemId),
    eq(authoredProblems.authorId, authorId),
  );
}

function isEditable(authorId: string, problemId: string) {
  return and(
    isOwn(authorId, problemId),
    inArray(authoredProblems.state, ['draft', 'returned']),
  );
}

function createNotFound(): NotFoundException {
  return new NotFoundException('없는 문제입니다.');
}

type ProblemRow = Pick<
  typeof authoredProblems.$inferSelect,
  keyof typeof columns
>;

function toRecord(row: ProblemRow): AuthoredProblemRecord {
  const { id, state, requestedAt, decidedAt, savedAt } = row;
  const base = { id, content: problemContentSchema.parse(row.content) };
  switch (state) {
    case 'draft':
      return { ...base, state, savedAt: savedAt.toISOString() };
    case 'waiting':
      return { ...base, state, requestedAt: toIso(requestedAt) };
    case 'returned':
      return {
        ...base,
        state,
        returnedAt: toIso(decidedAt),
        hasEdits: decidedAt !== null && savedAt > decidedAt,
        notes: [...row.notes],
      };
    case 'approved':
      return { ...base, state, approvedAt: toIso(decidedAt) };
    default:
      throw new Error(`처리하지 않은 상태: ${state satisfies never}`);
  }
}

/** 상태마다 있어야 하는 시각은 DB의 check가 지킨다. */
function toIso(date: Date | null): string {
  if (date === null) {
    throw new Error('상태에 맞는 시각이 없습니다.');
  }
  return date.toISOString();
}
