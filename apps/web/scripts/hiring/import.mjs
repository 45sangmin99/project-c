// 3487에서 사용했던 브라우저 기본 데이터를 한 번만 이관한다.
// apps/web에서 TZ=Asia/Seoul npx tsx scripts/hiring/import.mjs
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { sampleScreening, sampleExam } from './screening.ts';
import { ongoingEntries, designJobId } from './assessment-session.ts';
import { resumeSections } from './application.ts';
import { designSections } from './design-application.ts';
import {
  cohort,
  task,
  skills,
  weights,
  developerResult,
  caseGroups,
} from './developer-results.ts';
import descriptions from './demo-descriptions.json' with { type: 'json' };
import { hiringReportSchema, assessmentSchema } from '@project-c/contracts';
const db = new Client({ connectionString: process.env.DATABASE_URL });
if (
  db.host !== '127.0.0.1' ||
  Number(db.port) !== 55487 ||
  db.database !== 'project_c' ||
  process.env.TZ !== 'Asia/Seoul'
)
  throw Error('3487 로컬 DB와 한국 시간대에서만 실행하세요.');
const q = async (s, p) => (await db.query(s, p)).rows;
await db.connect();
try {
  await q('begin');
  const org = '00000000-0000-4000-8000-000000001000';
  const [job] = await q(
    'select * from openings where organization_id=$1 and exam_id=$2 for update',
    [org, sampleExam],
  );
  const design = '[공개채용] 2027 신입 프로덕트 디자이너 채용';
  if (
    !job ||
    (
      await q('select id from openings where organization_id=$1 and title=$2', [
        org,
        design,
      ])
    ).length
  )
    throw Error('대상 공고가 없거나 이미 이관됨');
  const original = await q(
    'select id,job_id as "jobId",stage,email,invite_id as "inviteId" from applications where job_id=$1 and screening_score is null order by created_at desc,name for update',
    [job.id],
  );
  if (original.length !== 115) throw Error('원본 지원자 확인 필요');
  const { generated, profiles } = sampleScreening(job.id);
  const entries = ongoingEntries(
    generated.filter((p) => p.stage === 'AI 평가').map((p) => p.id),
  );
  const jd = descriptions['신입 프로덕트 디자이너'];
  const [designer] = await q(
    "insert into openings (organization_id,title,department,experience,employment,intake,description,ideal_candidate,owner_id,reviewer_id,stages,created_at) values ($1,$2,'디자인','신입','정규직','접수 예정',$3,$4,$5,$6,$7,$8) returning id",
    [
      org,
      design,
      jd.description,
      jd.idealCandidate,
      job.owner_id,
      job.reviewer_id,
      job.stages,
      new Date(+job.created_at - 1),
    ],
  );
  const [round] = await q(
    'insert into hiring_rounds(job_id,title,definition) select $1,name,$2 from exams where id=$3 and organization_id=$4 returning id',
    [job.id, assessmentSchema.parse(cohort), sampleExam, org],
  );
  await q('insert into hiring_rounds(job_id,title) values($1,$2)', [
    designer.id,
    '프로덕트 디자인 실무 평가 · 모바일 주문서 개선',
  ]);
  const graded = [];
  const rows = generated.map((p) => {
    const id = randomUUID(),
      a = profiles.get(p.id),
      entry = entries.get(p.id);
    if (entry) {
      let report = null;
      if (entry.state === '채점 완료') {
        const r = developerResult(entry.reportIndex);
        const question = !r.evidence.tests[2]
          ? '같은 고객이 같은 금액으로 주문 B를 새로 만들었다면, A의 재시도와 어떻게 구분하시겠어요?'
          : r.evidence.tests[3]
            ? '결제 승인 직후 서버가 중단되면 재시도 요청을 어떻게 처리하시겠어요?'
            : '두 서버가 주문 A를 동시에 처리할 때 어느 시점에서 중복을 막을 수 있을까요?';
        report = hiringReportSchema.parse({
          ...r,
          task,
          idealCandidate: cohort.idealCandidate,
          skills,
          weights,
          caseGroups,
          question,
        });
      }
      graded.push({
        id,
        state: entry.state,
        report,
        start: new Date(entry.start),
        end: new Date(entry.end),
      });
    }
    const { role, school, major, graduation, portfolio } = a;
    const profile = {
      role,
      school,
      major,
      graduation,
      portfolio,
      rows: portfolio ? designSections(a) : resumeSections(a),
    };
    return {
      id,
      job: p.jobId === designJobId ? designer.id : job.id,
      name: p.name,
      stage: p.stage,
      score: a.total,
      role,
      profile,
    };
  });
  for (let i = 0; i < rows.length; i += 200)
    await q(
      'insert into applications(id,job_id,name,stage,screening_score,position,profile) select id,job,name,stage,score,role,profile from jsonb_to_recordset($1::jsonb) as r(id uuid,job uuid,name text,stage text,score int,role text,profile jsonb)',
      [JSON.stringify(rows.slice(i, i + 200))],
    );
  await q(
    'insert into hiring_entries(person_id,round_id,state,report,starts_at,ends_at) select id,$1,state,report,"start","end" from jsonb_to_recordset($2::jsonb) as r(id uuid,state text,report jsonb,"start" timestamptz,"end" timestamptz)',
    [round.id, JSON.stringify(graded)],
  );
  console.log('profiles', rows.length, 'entries', graded.length);
  await q('commit');
} finally {
  await db.end();
}
