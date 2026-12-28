import { randomUUID } from 'node:crypto';
import type { Database } from '@project-c/database';
import { sql } from 'drizzle-orm';
import { type Applicant, SEGMENT_MS } from './plan.ts';

/** 이만큼 시험을 본 것처럼 기록을 채운다. */
const HISTORY_SEGMENTS = 450;

/** 시험을 75분 동안 본 응시자들을 만든다. 영상은 측정을 시작하는 때까지 빈틈없이 이어진다. */
export async function seedApplicants(
  db: Database,
  count: number,
  startsAt: number,
): Promise<Applicant[]> {
  const applicants = Array.from({ length: count }, (_, index) => {
    const sessionId = randomUUID();
    return {
      sessionId,
      inviteToken: `load-${count}-${index}`,
      computerToken: `computer-${sessionId}`,
      phoneToken: `phone-${sessionId}`,
      phaseMs: Math.floor((SEGMENT_MS * index) / count),
    };
  });
  const rows = JSON.stringify(
    applicants.map(({ sessionId, inviteToken, phaseMs }) => ({
      id: sessionId,
      invite: inviteToken,
      started: new Date(
        // 측정 중의 첫 조각은 phaseMs에 녹화를 마친다.
        startsAt + phaseMs - (HISTORY_SEGMENTS + 1) * SEGMENT_MS,
      ).toISOString(),
    })),
  );
  await db.execute(sql`
    create temporary table seeded on commit preserve rows as
    select * from json_to_recordset(${rows}::json)
      as t(id uuid, invite text, started timestamptz)`);
  await db.execute(sql`
    insert into proctoring_sessions
      (id, mode, problem_id, invite_token, access_token_hash, started_at, expires_at, files_expire_at, created_at)
    select id, 'exam', 'load', invite, encode(sha256(('computer-' || id)::bytea), 'hex'),
      started, now() + interval '30 days', now() + interval '14 days', started
    from seeded`);
  await db.execute(sql`
    insert into proctoring_phones (session_id, access_token_hash, seen_at)
    select id, encode(sha256(('phone-' || id)::bytea), 'hex'), ${new Date(startsAt).toISOString()}::timestamptz
    from seeded`);
  // 실제로는 여러 응시자의 조각이 시간 순서로 섞여 쌓인다. 100개에 하나는 얼굴이 없는 조각이다.
  await db.execute(sql`
    insert into proctoring_segments
      (id, session_id, channel, mime_type, byte_size, started_at, duration_ms, uploaded_at, face_counts, face_similarity, head_yaws)
    select gen_random_uuid(), s.id, c.channel, 'video/webm', 500000,
      s.started + make_interval(secs => k * 10), ${SEGMENT_MS},
      s.started + make_interval(secs => k * 10 + 10.3),
      case when c.channel = 'camera' then array_fill(case when k % 100 = 50 then 0 else 1 end, array[10]) end,
      case when c.channel = 'camera' and k % 100 <> 50 then 0.7 end,
      case when c.channel = 'camera' and k % 100 <> 50 then
        array(select ((k * 7 + n * 13) % 31 - 15)::smallint from generate_series(1, 10) n) end
    from generate_series(0, ${HISTORY_SEGMENTS - 1}) k
      cross join seeded s
      cross join (values ('camera'), ('screen'), ('phone')) c(channel)
    order by k`);
  await db.execute(sql`
    insert into proctoring_events (id, session_id, type, started_at, ended_at)
    select gen_random_uuid(), id, 'window-left',
      started + make_interval(mins => m), started + make_interval(mins => m, secs => 5)
    from seeded cross join (values (10), (30), (50)) t(m)`);
  // 요약은 응시하는 동안 계산되어 있다. 측정하는 동안 바뀐 것만 다시 계산한다.
  await db.execute(sql`
    insert into proctoring_statuses (session_id, computer_seen_at)
    select id, ${new Date(startsAt).toISOString()}::timestamptz from seeded`);
  await db.execute(sql`drop table seeded`);
  await db.execute(sql`vacuum analyze`);
  return applicants;
}
