// 3487의 기존 표준 시험 중 제출을 완료한 응시자의 기록만 이관한다.
import { Client } from 'pg';
import { examReportSchema } from '@project-c/contracts';
import { sampleResults, RUBRIC_VERSION } from './results.ts';
import { toSampleKey } from './sample-ids.ts';
const db = new Client({ connectionString: process.env.DATABASE_URL });
if (
  db.host !== '127.0.0.1' ||
  Number(db.port) !== 55487 ||
  db.database !== 'project_c'
)
  throw Error('3487 로컬 DB에서만 실행하세요.');
await db.connect();
try {
  const rows = Object.entries(sampleResults).map(([key, value]) => ({
    key,
    evidence: examReportSchema.parse({
      ...value,
      rubricVersion: RUBRIC_VERSION,
    }),
  }));
  const ids = Array.from(
    { length: 8 },
    (_, i) => '00000000-0000-4000-8000-00000000010' + (i + 1),
  );
  const matches = await db.query(
    "select i.id,i.exam_id from exam_invites i join exams e on e.id=i.exam_id where e.organization_id=$1 and i.id=any($2::uuid[]) and i.state='completed' and i.withdrawn_at is null",
    ['00000000-0000-4000-8000-000000001000', ids],
  );
  const reports = matches.rows
    .map(({ id, exam_id }) => ({
      id,
      evidence: rows.find(
        (r) => r.key === toSampleKey(exam_id) + '-' + toSampleKey(id),
      )?.evidence,
    }))
    .filter((r) => r.evidence);
  const result = await db.query(
    'insert into exam_reports(invite_id,evidence) select id,evidence from jsonb_to_recordset($1::jsonb) as r(id uuid,evidence jsonb) on conflict do nothing',
    [JSON.stringify(reports)],
  );
  console.log(result.rowCount);
} finally {
  await db.end();
}
