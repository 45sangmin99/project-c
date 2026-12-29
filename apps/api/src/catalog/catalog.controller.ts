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
import {
  problemRating,
  publicSummary,
  publicProblem,
  workspaceProblem,
  type ProblemRating,
  type PublicSummary,
  type PublicProblem,
} from '@project-c/contracts';
import {
  type Database,
  problems as p,
  problemVersions as v,
  problemRatings as r,
  workspaces as w,
} from '@project-c/database';
import { and, asc, desc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DATABASE } from '../database/database.module.js';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';

const versionJoin = and(
  eq(v.id, p.currentVersionId),
  eq(v.problemId, p.id),
  eq(v.state, 'PUBLISHED'),
);
const summary = () => ({
  id: p.id,
  versionId: v.id,
  number: v.number,
  source: p.source,
  audience: v.audience,
  title: v.title,
  client: v.client,
  job: v.job,
  difficulty: v.difficulty,
  request: v.request,
  timeLimitMinutes: sql<number>`${v.durationSeconds} / 60`,
  sourceUrl: v.sourceUrl,
  keywords: sql<string[]>`coalesce(${v.details}->'keywords','[]'::jsonb)`,
  hasFollowUp: sql<boolean>`coalesce((${v.details}->>'hasFollowUp')::boolean,false)`,
  workspace: sql<boolean>`${v.materialsKey} is not null and ${process.env.WORKSPACES_ENABLED === 'true'}::boolean`,
});

function averages(db: Database) {
  return db
    .select({
      versionId: w.problemVersionId,
      score: sql<number>`round(avg(${r.stars}),1)`.mapWith(Number).as('rating'),
      total: sql<number>`count(*)`.mapWith(Number).as('rating_count'),
    })
    .from(r)
    .innerJoin(w, and(eq(w.id, r.attemptId), eq(w.state, 'SUBMITTED')))
    .where(isNotNull(w.problemVersionId))
    .groupBy(w.problemVersionId)
    .as('ratings');
}
function scores(stats: ReturnType<typeof averages>) {
  return {
    averageRating: stats.score,
    ratingCount: sql<number>`coalesce(${stats.total},0)`.mapWith(Number),
  };
}

@Controller('practice-problems')
export class CatalogController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(): Promise<{ problems: PublicSummary[]; migrated: string[] }> {
    const stats = averages(this.db);
    const [rows, registered] = await Promise.all([
      this.db
        .select({ ...summary(), ...scores(stats) })
        .from(p)
        .innerJoin(v, versionJoin)
        .leftJoin(stats, eq(stats.versionId, v.id))
        .where(eq(p.listed, true))
        .orderBy(asc(p.position), asc(p.createdAt), asc(p.id))
        .limit(10000),
      this.db
        .select({ id: p.id })
        .from(p)
        .where(and(ne(p.source, '회원 출제'), isNotNull(p.currentVersionId)))
        .orderBy(asc(p.position))
        .limit(10000),
    ]);
    return {
      problems: rows.map((row) => publicSummary.parse(row)),
      migrated: registered.map((row) => row.id),
    };
  }

  @Get(':problem')
  @Header('Cache-Control', 'no-store')
  async detail(
    @Param('problem', { schema: workspaceProblem }) id: string,
  ): Promise<PublicProblem> {
    return this.readDetails(id);
  }

  @Get(':problem/versions/:version')
  @Header('Cache-Control', 'no-store')
  async previous(
    @Param('problem', { schema: workspaceProblem }) id: string,
    @Param('version', { schema: z.uuid() }) version: string,
  ) {
    return this.readDetails(id, version);
  }

  private async readDetails(
    id: string,
    version?: string,
  ): Promise<PublicProblem> {
    const stats = averages(this.db);
    const [row] = await this.db
      .select({
        ...summary(),
        ...scores(stats),
        implementation: sql<unknown>`${v.details}->'implementation'`,
        deliverables: sql<unknown>`${v.details}->'deliverables'`,
        submissionLinks: sql<unknown>`${v.details}->'submissionLinks'`,
        acceptFiles: sql<unknown>`${v.details}->'acceptFiles'`,
        sections: sql<unknown>`case when ${v.rights}='serve' then coalesce(${v.details}->'sections','[]'::jsonb) else '[]'::jsonb end`,
        scene: sql<
          string | null
        >`case when ${v.rights}='serve' then ${v.details}->>'scene' end`,
        attachments: sql<unknown>`case when ${v.rights}='serve' then coalesce(${v.details}->'attachments','[]'::jsonb) else '[]'::jsonb end`,
        // 허가된 원문만 노출한다. 저장 전용 원문이나 채점 정보는 공개 조회에 포함하지 않는다.
        statement: sql<
          string | null
        >`case when ${v.rights}='serve' then ${v.details}->>'statement' end`,
      })
      .from(p)
      .innerJoin(
        v,
        version
          ? and(
              eq(v.id, version),
              eq(v.problemId, p.id),
              eq(v.state, 'PUBLISHED'),
            )
          : versionJoin,
      )
      .leftJoin(stats, eq(stats.versionId, v.id))
      .where(eq(p.id, id));
    if (!row) throw new NotFoundException();
    return publicProblem.parse({
      ...row,
      implementation: row.implementation ?? undefined,
      deliverables: row.deliverables ?? undefined,
      submissionLinks: row.submissionLinks ?? undefined,
      acceptFiles: row.acceptFiles ?? undefined,
      sections: row.scene
        ? [{ title: '상황', items: [row.scene] }]
        : row.sections,
      statement: row.statement ?? undefined,
    });
  }

  @Get(':problem/reviews')
  @Header('Cache-Control', 'no-store')
  async reviews(@Param('problem', { schema: workspaceProblem }) id: string) {
    const stats = averages(this.db);
    const filter = and(eq(v.problemId, id), eq(v.state, 'PUBLISHED'));
    const [versions, rows] = await Promise.all([
      this.db
        .select({
          number: v.number,
          current: sql<boolean>`${p.currentVersionId}=${v.id}`,
          ...scores(stats),
        })
        .from(v)
        .innerJoin(p, eq(p.id, v.problemId))
        .leftJoin(stats, eq(stats.versionId, v.id))
        .where(filter)
        .orderBy(desc(v.number))
        .limit(100),
      this.db
        .select({
          number: v.number,
          stars: r.stars,
          review: r.review,
          createdAt: r.createdAt,
        })
        .from(r)
        .innerJoin(w, and(eq(w.id, r.attemptId), eq(w.state, 'SUBMITTED')))
        .innerJoin(v, eq(v.id, w.problemVersionId))
        .where(filter)
        .orderBy(desc(r.createdAt))
        .limit(100),
    ]);
    if (!versions.length) throw new NotFoundException();
    return {
      versions,
      reviews: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  @Get(':problem/reviews/:attempt')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(UserGuard)
  async own(
    @User() user: CurrentUser,
    @Param('problem', { schema: workspaceProblem }) problem: string,
    @Param('attempt', { schema: z.uuid() }) attempt: string,
  ) {
    const [review] = await this.db
      .select({ stars: r.stars, review: r.review })
      .from(r)
      .innerJoin(w, eq(w.id, r.attemptId))
      .where(
        and(eq(w.id, attempt), eq(w.userId, user.id), eq(w.problemId, problem)),
      );
    return { rating: review ?? null };
  }

  @Post(':problem/reviews/:attempt')
  @UseGuards(UserGuard)
  async rate(
    @User() user: CurrentUser,
    @Param('problem', { schema: workspaceProblem }) problem: string,
    @Param('attempt', { schema: z.uuid() }) attempt: string,
    @Body({ schema: problemRating }) input: ProblemRating,
  ) {
    const [submitted] = await this.db
      .select({ id: w.id })
      .from(w)
      .innerJoin(
        v,
        and(eq(w.problemVersionId, v.id), eq(v.problemId, w.problemId)),
      )
      .where(
        and(
          eq(w.userId, user.id),
          eq(w.id, attempt),
          eq(w.problemId, problem),
          eq(w.state, 'SUBMITTED'),
          eq(v.state, 'PUBLISHED'),
        ),
      );
    if (!submitted)
      throw new NotFoundException('제출한 본인 응시만 리뷰할 수 있습니다.');
    const [saved] = await this.db
      .insert(r)
      .values({ attemptId: submitted.id, ...input })
      .onConflictDoNothing()
      .returning({ stars: r.stars, review: r.review });
    if (!saved)
      throw new ConflictException('이미 이 응시에 리뷰를 남겼습니다.');
    return saved;
  }
}
