import { bundledMaterial } from './practice-materials.js';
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
  assessmentType,
  problemRating,
  publicProblem,
  workspaceProblem,
  type ProblemRating,
  type PublicProblem,
} from '@project-c/contracts';
import {
  type Database,
  problems as p,
  problemVersions as v,
  problemRatings as r,
  workspaces as w,
} from '@project-c/database';
import { and, desc, eq, isNotNull, isNull, like, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DATABASE } from '../database/database.module.js';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import {
  averages,
  listPublished,
  type PublishedList,
  scores,
  summary,
  versionJoin,
} from './published-problems.js';

@Controller('practice-problems')
export class CatalogController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Promise<PublishedList> {
    return listPublished(this.db);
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

  // 공개 목록을 거치지 않고 본인 홈에서 기존 작업 공간으로 복귀할 때 쓴다.
  @Get('mine/resume')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(UserGuard)
  async unlistedAttempt(@User() user: CurrentUser) {
    const [attempt] = await this.db
      .select({ id: p.id, attemptId: w.id, title: v.title, client: v.client })
      .from(w)
      .innerJoin(p, eq(p.id, w.problemId))
      .innerJoin(v, and(eq(v.id, w.problemVersionId), versionJoin))
      .where(
        and(
          eq(w.userId, user.id),
          isNull(w.endedAt),
          eq(p.listed, false),
          like(p.id, 'rastra-%'),
        ),
      )
      .limit(1);
    return { attempt: attempt ?? null };
  }

  // 공개가 끝난 생성 문제는 기존 응시자의 풀이와 결과 화면에서만 읽는다.
  @Get(':problem/attempt-copy')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(UserGuard)
  async attemptCopy(
    @User() user: CurrentUser,
    @Param('problem', { schema: workspaceProblem }) id: string,
  ) {
    if (!id.startsWith('rastra-')) throw new NotFoundException();
    return this.readDetails(id, undefined, user.id);
  }

  private async readDetails(
    id: string,
    version?: string,
    member?: string,
  ): Promise<PublicProblem> {
    const stats = averages(this.db);
    const [row] = await this.db
      .select({
        ...summary(),
        origin: sql<string>`${v.details}->>'origin'`,
        rastraKind: sql<
          string | null
        >`case when ${v.rights}='serve' then ${v.details}->>'rastraKind' end`,
        briefHash: sql<string>`${v.details}->>'briefHash'`,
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
      .where(
        and(
          eq(p.id, id),
          id.startsWith('rastra-') ? eq(p.listed, !member) : undefined,
          member
            ? sql`exists (select 1 from ${w}
                where ${w.userId}=${member} and ${w.problemId}=${p.id}
                and ${w.problemVersionId}=${v.id}
                and (${w.endedAt} is null or ${w.state}='SUBMITTED'))`
            : undefined,
        ),
      );
    if (!row) throw new NotFoundException();
    const material = bundledMaterial({
      problemId: row.id,
      number: row.number,
      details: { origin: row.origin, briefHash: row.briefHash },
    });
    return publicProblem.parse({
      ...row,
      ...(id.startsWith('rastra-') &&
      row.origin === 'rastra' &&
      assessmentType.safeParse(row.rastraKind).success
        ? { assessmentType: row.rastraKind }
        : {}),
      implementation: row.implementation ?? undefined,
      deliverables: row.deliverables ?? undefined,
      submissionLinks: row.submissionLinks ?? undefined,
      acceptFiles: row.acceptFiles ?? undefined,
      sections:
        material?.brief.sections ??
        (row.scene ? [{ title: '상황', items: [row.scene] }] : row.sections),
      statement: row.statement ?? undefined,
    });
  }

  @Get(':problem/reviews')
  @Header('Cache-Control', 'no-store')
  async reviews(@Param('problem', { schema: workspaceProblem }) id: string) {
    const stats = averages(this.db);
    const filter = and(
      eq(v.problemId, id),
      eq(v.state, 'PUBLISHED'),
      id.startsWith('rastra-') ? eq(p.listed, true) : undefined,
    );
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
        .innerJoin(p, eq(p.id, v.problemId))
        .where(and(filter, isNotNull(w.userId)))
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
