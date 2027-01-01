import { publicSummary, type PublicSummary } from '@project-c/contracts';
import {
  type Database,
  problems as p,
  problemVersions as v,
  problemRatings as r,
  workspaces as w,
} from '@project-c/database';
import { and, asc, eq, isNotNull, ne, sql } from 'drizzle-orm';

export const versionJoin = and(
  eq(v.id, p.currentVersionId),
  eq(v.problemId, p.id),
  eq(v.state, 'PUBLISHED'),
);
export const summary = () => ({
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

export function averages(db: Database) {
  return db
    .select({
      versionId: w.problemVersionId,
      score: sql<number>`round(avg(${r.stars}),1)`.mapWith(Number).as('rating'),
      total: sql<number>`count(*)`.mapWith(Number).as('rating_count'),
    })
    .from(r)
    .innerJoin(w, and(eq(w.id, r.attemptId), eq(w.state, 'SUBMITTED')))
    .where(and(isNotNull(w.problemVersionId), isNotNull(w.userId)))
    .groupBy(w.problemVersionId)
    .as('ratings');
}
export function scores(stats: ReturnType<typeof averages>) {
  return {
    averageRating: stats.score,
    ratingCount: sql<number>`coalesce(${stats.total},0)`.mapWith(Number),
  };
}

export interface PublishedList {
  readonly problems: PublicSummary[];
  /** DB로 옮긴 문제. 웹의 파일로 다시 노출하지 않는다. */
  readonly migrated: string[];
}

export async function listPublished(db: Database): Promise<PublishedList> {
  const stats = averages(db);
  const [rows, registered] = await Promise.all([
    db
      .select({ ...summary(), ...scores(stats) })
      .from(p)
      .innerJoin(v, versionJoin)
      .leftJoin(stats, eq(stats.versionId, v.id))
      .where(eq(p.listed, true))
      .orderBy(asc(p.position), asc(p.createdAt), asc(p.id))
      .limit(10000),
    db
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

/** 공개를 허가받은 지문만 문제별로 이어 붙인다. */
export async function readPublishedTexts(
  db: Database,
): Promise<ReadonlyMap<string, string>> {
  const rows = await db
    .select({
      id: p.id,
      text: sql<string>`concat_ws(E'\\n', ${v.details}->>'scene', ${v.details}->>'statement', ${v.details}->>'sections')`,
    })
    .from(p)
    .innerJoin(v, versionJoin)
    .where(and(eq(p.listed, true), eq(v.rights, 'serve')))
    .limit(10000);
  return new Map(rows.map(({ id, text }) => [id, text]));
}
