import { Client } from 'pg';
import { hiringReportSchema } from '@project-c/contracts';
import { sampleScreening } from './screening.ts';
import { completeSample } from '../../src/app/(company)/company/hiring/remaining-reviews.ts';
import assert from 'node:assert/strict';
const job = '80ba1093-06a3-4e51-8319-208e1ddebe6f';
const db = new Client({ connectionString: process.env.DATABASE_URL });
assert(
  db.host === '127.0.0.1' &&
    Number(db.port) === 55487 &&
    db.database === 'project_c',
);
const { generated, profiles } = sampleScreening(job);
const expected = generated.filter(
  (p) => p.jobId === job && p.stage === 'AI 평가',
);
assert.equal(expected.length, 39);
await db.connect();
try {
  await db.query('begin');
  const { rows } = await db.query(
    `select e.person_id,e.round_id,a.name,a.position,a.screening_score,e.report,e.state
 from applications a join hiring_entries e on a.id=e.person_id
 join openings o on o.id=a.job_id
 where a.job_id=$1 and o.organization_id=$2 and a.email='' and a.profile is not null and a.invite_id is null for update of e`,
    [job, '00000000-0000-4000-8000-000000001000'],
  );
  assert.equal(rows.length, 39);
  assert.equal(new Set(rows.map((p) => p.round_id)).size, 1);
  const base = hiringReportSchema.parse(rows.find((p) => p.report).report);
  assert.equal(base.task.title, '중복 결제 방지 로직 검토');
  const prompts = new Set();
  let added = 0;
  for (const [i, p] of expected.entries()) {
    const a = profiles.get(p.id);
    const row = rows.find(
      (r) =>
        r.name === p.name &&
        r.position === a.role &&
        r.screening_score === a.total,
    );
    assert(row);
    if (row.report) {
      assert.equal(row.state, '채점 완료');
      prompts.add(row.report.evidence.prompt);
      continue;
    }
    const report = hiringReportSchema.parse(completeSample(i, base));
    assert(report.total < 100 && report.total >= 0);
    prompts.add(report.evidence.prompt);
    const update = await db.query(
      "update hiring_entries set state='채점 완료',report=$1 where person_id=$2 and round_id=$3 and report is null and state=$4",
      [JSON.stringify(report), row.person_id, row.round_id, row.state],
    );
    assert.equal(update.rowCount, 1);
    added++;
  }
  assert.equal(prompts.size, 39);
  await db.query(process.argv.includes('--apply') ? 'commit' : 'rollback');
  console.log({ added, distinct: prompts.size });
} finally {
  await db.end();
}
