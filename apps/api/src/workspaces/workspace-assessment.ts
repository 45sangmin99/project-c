import {
  assessmentType,
  toAssessmentSheet,
  type AssessmentSheet,
  type WorkspaceAssessment,
} from '@project-c/contracts';
import { sql } from 'drizzle-orm';
import { fail, isWorking, loginExpired } from './workspace-policy.js';
import type { WorkspaceStore } from './workspace-store.js';

// 준비 단계의 SELECT에는 지문과 첨부 자체를 넣지 않는다. 시작 후에도 발행 시 등록한 starter만 허용한다.
const contents = sql`, j.id, case when j.package->>'kind'=j.draft->>'assessment'
  then jsonb_build_object('assessment', j.draft->>'assessment', 'candidate', j.draft->'candidate') end as draft,
  coalesce((select jsonb_agg(jsonb_build_object('path', f->>'path', 'body',
      case when f->>'path'='events.txt' and f->>'encoding' is null
        then replace(encode(convert_to(f->>'body','UTF8'),'base64'),chr(10),'')
        else f->>'body' end) order by f->>'path')
    from jsonb_array_elements(j.package->'files') as files(f)
    join public.problem_files pf on pf.version_id=v.id and pf.path=(f->>'path') and pf.kind='starter'
    where f->>'kind'='starter' and (
      (f->>'path'='events.txt' and f->>'encoding' is null) or
      (f->>'encoding'='base64' and f->>'path' in ('brief.pdf','evidence.png','ledger.xlsx'))
    )), '[]'::jsonb) as attachments`;

// 구형 전문평가에는 본문 자료만 있다. 원장 정정형은 네 자료를 전부 확인해야 한다.
function hasMaterials(sheet: AssessmentSheet): boolean {
  const paths = new Set(sheet.files.map((file) => file.path));
  if (paths.size !== sheet.files.length) return false;
  if (sheet.assessment === 'knowledge') return paths.size === 0;
  if (sheet.assessment === 'professional' && !paths.size) {
    return !sheet.submission.includes('corrected.csv');
  }
  if (!paths.has('brief.pdf') || !paths.has('evidence.png')) return false;
  if (sheet.assessment === 'application') {
    if (sheet.answerFormat !== 'decision-v1') return paths.size === 2;
    // 공개된 이력과 채점기가 사용하는 자료가 일치할 때만 시작한다.
    const events = sheet.files.find((file) => file.path === 'events.txt');
    return (
      paths.size === 3 &&
      !!events &&
      !!sheet.materials &&
      Buffer.from(events.body, 'base64').toString('utf8') === sheet.materials
    );
  }
  return paths.has('ledger.xlsx') && paths.has('events.txt');
}

export async function readWorkspaceAssessment(
  store: Pick<WorkspaceStore, 'owned' | 'db'>,
  userId: string,
  id: string,
): Promise<WorkspaceAssessment> {
  const a = await store.owned(userId, id);
  const ready = a.state === 'READY';
  if (
    a.endedAt ||
    (ready ? loginExpired(a) : !a.startedAt || !a.deadlineAt || !isWorking(a))
  )
    fail('NOT_RUNNING', '응시 가능한 상태가 아닙니다.', 403);

  const empty = { assessmentType: null, sheet: null };
  if (!a.problemVersionId || !a.problemId.startsWith('rastra-')) return empty;

  // 삭제로 목록에서 내려가도 이미 발급한 응시는 같은 공개판으로 마칠 수 있다.
  const {
    rows: [row],
  } = await store.db.execute(sql`
    select v.details->>'rastraKind' as assessment ${ready ? sql`` : contents}
    from public.workspaces w
    join public.problem_versions v on v.id=w.problem_version_id and v.problem_id=w.problem_id
    join rastra_jobs j on j.publication=v.id and v.problem_id=('rastra-'||j.id::text)
    where w.id=${id} and w.user_id=${userId} and w.problem_version_id=${a.problemVersionId}
      and w.generation=${a.generation} and w.state=${a.state} and w.ended_at is null
      ${ready ? sql`` : sql`and w.started_at is not null and w.paused_at is null and w.deadline_at>now()`}
      and v.state='PUBLISHED' and v.rights='serve' and v.details->>'origin'='rastra'
      and j.state in ('PUBLISHED','SUPERSEDED')`);
  if (!row)
    fail(
      'ASSESSMENT_UNAVAILABLE',
      '응시 문제의 공개판을 확인할 수 없습니다.',
      503,
    );
  const type = assessmentType.safeParse(row?.assessment);
  if (!type.success) return empty;
  if (ready) return { assessmentType: type.data, sheet: null };

  try {
    const sheet = toAssessmentSheet(row);
    if (!hasMaterials(sheet)) throw new Error('MATERIALS');
    return { assessmentType: type.data, sheet };
  } catch {
    fail('ASSESSMENT_INVALID', '평가 자료를 불러오지 못했습니다.', 503);
  }
}
