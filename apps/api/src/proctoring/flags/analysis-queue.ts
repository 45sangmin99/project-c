import { type Database, proctoringSegments } from '@project-c/database';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { areFilesClosed } from '../session-files.js';
import { MAX_ANALYSIS_FAILURES } from './face-spans.js';

/** 다른 곳에서 쓰는 advisory lock과 섞이지 않게 하는 번호 */
const LOCK_SPACE = 20_261_226;

const queuedSegmentSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  mimeType: z.string(),
  durationMs: z.int(),
});
export type QueuedSegment = z.infer<typeof queuedSegmentSchema>;

/**
 * - failed: 조각을 읽을 수 없다. 실패한 횟수에 넣는다.
 * - postponed: 저장소가 꺼진 것처럼 조각의 탓이 아니다. 횟수에 넣지 않고 나중에 다시 한다.
 * - discarded: 세는 사이에 영상을 폐기했다. 횟수에 넣지 않고, 다시 꺼내지도 않는다.
 */
export type Analysis =
  | { readonly status: 'counted'; readonly faceCounts: readonly number[] }
  | { readonly status: 'failed' | 'postponed' | 'discarded' };

/**
 * 얼굴을 셀 조각을 올라온 순서대로 최대 limit개 꺼내 analyze에 넘기고 결과를 적는다. 영상을 폐기한 감독은 건너뛴다.
 *
 * - 꺼낼 때 실패 횟수를 먼저 올리고 성공하면 되돌린다. 조각 때문에 프로세스가 죽어도 횟수가 남아 멈춘다.
 * - 분석하는 동안 트랜잭션 대신 연결에 묶인 advisory lock을 잡는다. 프로세스가 죽으면 연결이 끊겨
 *   바로 풀리므로 다른 작업자가 다시 처리한다.
 */
export async function takeSegments(
  db: Database,
  limit: number,
  analyze: (segment: QueuedSegment) => Promise<Analysis>,
): Promise<Analysis[]> {
  const connection = await db.$client.connect();
  let failure: Error | undefined;
  // 분석하는 동안 연결이 끊기면 pg가 이 이벤트로 알린다. 듣지 않으면 프로세스가 죽는다.
  function handleError(error: Error): void {
    failure = error;
  }
  connection.on('error', handleError);
  try {
    const segments = await claim(drizzle(connection), limit);
    // 하나를 적지 못해도 나머지가 끝날 때까지 잠금을 풀지 않는다.
    const results = await Promise.allSettled(
      segments.map(async (segment) => {
        const analysis = await analyze(segment);
        await save(db, segment.id, analysis);
        return analysis;
      }),
    );
    return results.map((result) => {
      if (result.status === 'rejected') {
        throw result.reason;
      }
      return result.value;
    });
  } finally {
    await connection
      .query('select pg_advisory_unlock_all()')
      .catch((error: Error) => {
        failure = error;
      });
    connection.off('error', handleError);
    // 잠금을 풀지 못한 연결은 다시 쓰지 않고 끊는다.
    connection.release(failure);
  }
}

/**
 * 잠그는 함수를 조각 테이블의 조건에 바로 쓰면 PostgreSQL이 limit보다 먼저 불러 모든 후보를 잠글 수 있다.
 * 꺼낼 조각을 picked에서 확정한 다음 그 행에만 부른다.
 */
async function claim(
  connection: NodePgDatabase,
  limit: number,
): Promise<QueuedSegment[]> {
  const { rows } = await connection.execute(sql`
    with picked as materialized (
      select id
      from proctoring_segments
      where channel = 'camera'
        and uploaded_at is not null
        and face_counts is null
        and analysis_failures < ${MAX_ANALYSIS_FAILURES}
        and not exists (
          select from proctoring_sessions
          where proctoring_sessions.id = proctoring_segments.session_id
            and ${areFilesClosed}
        )
        and not exists (
          select from pg_locks
          where locktype = 'advisory'
            and database = (select oid from pg_database where datname = current_database())
            and classid = ${LOCK_SPACE}::oid
            and objid::bigint = hashtext(proctoring_segments.id::text)::bigint & 4294967295
        )
      order by uploaded_at
      limit ${limit}
      for update skip locked
    ), locked as materialized (
      select id
      from picked
      where pg_try_advisory_lock(${LOCK_SPACE}, hashtext(id::text))
    )
    update proctoring_segments
    set analysis_failures = analysis_failures + 1
    from locked
    where proctoring_segments.id = locked.id
    returning
      proctoring_segments.id,
      session_id as "sessionId",
      mime_type as "mimeType",
      duration_ms as "durationMs"
  `);
  return z.array(queuedSegmentSchema).parse(rows);
}

async function save(
  db: Database,
  segmentId: string,
  analysis: Analysis,
): Promise<void> {
  if (analysis.status === 'failed') {
    return;
  }
  await db
    .update(proctoringSegments)
    .set({
      analysisFailures: sql`${proctoringSegments.analysisFailures} - 1`,
      ...(analysis.status === 'counted' && {
        faceCounts: [...analysis.faceCounts],
      }),
    })
    .where(
      and(
        eq(proctoringSegments.id, segmentId),
        isNull(proctoringSegments.faceCounts),
      ),
    );
}
