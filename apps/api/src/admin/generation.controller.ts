import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  generationAction,
  generationCatalogQuery,
  generationDashboard,
  generationDetail,
  generationPageSize,
  type GenerationAction,
  type GenerationCatalogQuery,
} from '@project-c/contracts';
import { type Database } from '@project-c/database';
import { and, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { DATABASE } from '../database/database.module.js';
import { User, UserGuard } from '../identity/user.guard.js';
import type { CurrentUser } from '../identity/access-token.js';
import { AdminGuard } from './admin.guard.js';
import type { Transaction } from '../workspaces/workspace-store.js';

// dev 전용 테스트 관리자. 일반 관리자 인증과 구분한다.
export const TRIAL_ADMIN_ID = '00000000-0000-4000-8000-00000000da01';
export const generationAttachments = sql`coalesce((select jsonb_agg(jsonb_build_object('path',f->>'path','body',
            case when f->>'path'='events.txt' then replace(encode(convert_to(f->>'body','UTF8'),'base64'),chr(10),'')
            else f->>'body' end) order by f->>'path')
          from jsonb_array_elements(j.package->'files') f
          where f->>'kind'='starter' and (f->>'path'='events.txt' or
           (f->>'encoding'='base64' and f->>'path' in ('brief.pdf','evidence.png','ledger.xlsx')))), '[]'::jsonb)`;
export const summary = sql`j.id,coalesce(j.draft->'candidate'->>'title',left(j.input->>'prompt',80),'수정본') as title,
 coalesce(j.draft->>'assessment',j.input->>'assessment') as assessment,
 case when v.state='FAILED' then 'UPLOAD_FAILED' else j.state end as state,j.revision,j.error,
 case when v.state='PUBLISHED' then v.problem_id end as published,j.created_at::text as created`;
const from = sql`from rastra_jobs j left join public.problem_versions v on j.publication=v.id`;

// 호출 기록이 아직 없는 상태와 실제 생성·검수 중인 단계를 구분한다.
export const trialStage = sql`case
  when j.state='RUNNING' and exists(select 1 from rastra_calls where job=j.id and stage='generate') then 'generate'
  when j.state in ('QUEUED','RUNNING') then 'select'
  when j.state='REVIEW' and exists(select 1 from rastra_calls where job=j.id and stage='review') then 'review'
  when j.state='REVIEW' then 'check'
  end`;

// 목록·잠금·실제 UPDATE 모두 같은 출처 조건을 쓴다. 회원 원본·자동 배치·기획 초안은 제외한다.
export const trialManageable = sql`(
  j.batch is null and cardinality(j.versions)=0
  and j.input->>'mode' in ('raon','repair')
  and j.draft->>'mode'='raon' and j.draft->>'author'='raon-1-mini'
  and j.draft->>'assessment' in ('knowledge','application','professional')
  and jsonb_typeof(j.draft->'candidate')='object'
  and (
    (j.publication is null and j.state in ('PASSED','HOLD','FAILED'))
    or exists (
      select 1 from public.problem_versions sv join public.problems sp on sp.id=sv.problem_id
      where sv.id=j.publication and sv.problem_id='rastra-'||j.id::text
        and sv.details->>'origin'='rastra' and sv.rights='serve'
        and sv.details->>'rastraKind'=j.draft->>'assessment'
        and sp.source='Sphinx 자체 실습' and (
          (j.state='PUBLISHED' and sv.state='PUBLISHED' and sp.current_version_id=sv.id)
          or (j.state='PREPARING' and sv.state='FAILED' and sp.current_version_id is null)
        )
    )
  )
) is true`;

export function catalogQuery(query: GenerationCatalogQuery, trial?: SQL) {
  // 두 관리자 화면은 같은 목록을 읽는다. 시험 계정에는 미완성 원본 프롬프트를 노출하지 않는다.
  const fields = trial
    ? sql`j.id, coalesce(j.draft->'candidate'->>'title',
            case when ${trial} then left(j.input->>'prompt',80) end,'출제 작업') as title,
        coalesce(j.draft->>'assessment',j.input->>'assessment') as assessment,
        case when v.state='FAILED' then 'UPLOAD_FAILED' else j.state end as state,
        j.revision,j.error,case when v.state='PUBLISHED' then v.problem_id end as published,
        j.created_at::text as created,${trialStage} as "previewStage",
        ${trial} as "canInspect", ${trialManageable} as manageable`
    : summary;
  const available = sql`select ${fields}, j.created_at as sort_time ${from}
    left join public.problems p on p.id=v.problem_id and p.current_version_id=v.id
    where j.state<>'SUPERSEDED' and (j.state<>'PUBLISHED' or (
      v.state='PUBLISHED' and v.problem_id='rastra-'||j.id::text
      and v.details->>'origin'='rastra' and p.listed
    ))`;
  const filter = and(
    query.view === 'public' ? sql`state='PUBLISHED'` : undefined,
    query.view === 'draft' ? sql`state<>'PUBLISHED'` : undefined,
    query.assessment === 'other'
      ? sql`assessment is null`
      : query.assessment !== 'all'
        ? sql`assessment=${query.assessment}`
        : undefined,
    query.q ? sql`strpos(lower(title),lower(${query.q}))>0` : undefined,
  );

  // 업로드·삭제 도중에도 탭별 건수, 검색 결과와 마지막 페이지를 같은 시점의 자료로 계산한다.
  return sql`with available as (
    ${available}
  ), filtered as (
    select * from available ${filter ? sql`where ${filter}` : sql.empty()}
  ), totals as (
    select count(*)::int as "all",
      count(*) filter (where state<>'PUBLISHED')::int as draft,
      count(*) filter (where state='PUBLISHED')::int as "public",
      (select count(*)::int from filtered) as total
    from available
  ), bounds as (
    select totals.*, ${generationPageSize}::int as "pageSize",
      least(${query.page}::int, greatest(1,ceil(total::numeric / ${generationPageSize})::int)) as page
    from totals
  )
  select to_jsonb(bounds) as catalog, coalesce((
    select jsonb_agg(to_jsonb(entry)-'sort_time' order by entry.sort_time desc,entry.id)
    from (select * from filtered order by sort_time desc,id
      limit ${generationPageSize} offset (select (page-1)*"pageSize" from bounds)) entry
  ),'[]'::jsonb) as jobs from bounds`;
}

// 별도 배포되는 출제 워커가 새 유형을 지원하는지 같은 DB의 연결에서 확인한다.
export const assessmentReady = sql`exists (select 1 from pg_stat_activity
  where datname=current_database() and application_name in ('rastra-worker-assessments-v1','rastra-worker-assessments-v2','rastra-worker-assessments-v3'))`;
const repairReady = sql`exists (select 1 from pg_stat_activity
  where datname=current_database() and application_name in ('rastra-worker-assessments-v2','rastra-worker-assessments-v3'))
  and not exists (select 1 from pg_stat_activity where datname=current_database()
    and application_name in ('rastra-worker','rastra-worker-assessments-v1'))`;
const reviewRecoveryReady = sql`exists (select 1 from pg_stat_activity
  where datname=current_database() and application_name='rastra-worker-assessments-v3')
  and not exists (select 1 from pg_stat_activity where datname=current_database()
    and application_name in ('rastra-worker','rastra-worker-assessments-v1','rastra-worker-assessments-v2'))`;
// 검수 결과가 없는 경우 원본으로 검수를 먼저 재개한다. 비공개 자료·권한 오류는 재시도하지 않는다.
const missedReview = sql`(j.report is null and j.error in (
    'FORMAT','REVIEW_LENGTH','REVIEW_JSON','REVIEW_SCHEMA','REVIEW_INCOMPLETE',
    'TIMEOUT','INTERRUPTED','NETWORK','PROVIDER','LIMIT','BUDGET','STOPPED','ABORT'
  )) is true`;
const repairable = sql`(j.state='HOLD' and j.publication is null
  and j.draft->>'mode'='raon' and j.draft->>'author'='raon-1-mini'
  and jsonb_typeof(j.draft->'verification')='object'
  and j.draft->>'kind' in ('knowledge','application','professional','policy','trend','audit','plan','incident')
  and (${missedReview} or jsonb_array_length(j.report->'issues')>0
    or j.report->'duplicate'->>'status' in ('SUSPECTED','DUPLICATE')
    or jsonb_array_length(j.report->'review'->'issues')>0
    or 'false' in (j.report->'review'->>'fair', j.report->'review'->>'consistent', j.report->'review'->>'solvable'))
  ) is true`;
const unavailable = () =>
  new ServiceUnavailableException('출제 서버가 준비되지 않았습니다.');
const invalid = () =>
  new ConflictException('상태가 바뀌었습니다. 목록을 새로 확인하세요.');

@ApiTags('문제 생성')
@Controller('admin/generation')
@UseGuards(UserGuard, AdminGuard)
export class GenerationController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async dashboard(
    @Query({ schema: generationCatalogQuery }) query?: GenerationCatalogQuery,
  ) {
    const [status, sources, jobs] = await Promise.all([
      this.db
        .execute(sql`select coalesce(h.ready and h.last_seen>now()-interval '55 seconds',false) as online,
    ${assessmentReady} as "assessmentReady",${repairReady} as "repairReady",${reviewRecoveryReady} as "reviewRecoveryReady",
    h.fault,h.indexed,s.revision,s.automatic,s.publishing,s.stopped,s.validated,s.daily_calls as "limit",
    (select count(*)::int from rastra_calls where started_at>=date_trunc('day',now(),'Asia/Seoul')) as calls
    from rastra_settings s cross join rastra_health h`),
      this.db
        .execute(sql`select c.version,c.title,s.state,(s.report->>'points')::int points,s.report from rastra_sources s
     join rastra_catalog c using(version) where c.eligible order by s.checked_at desc limit 200`),
      this.db.execute(
        query?.view
          ? catalogQuery(query)
          : sql`select ${summary} ${from} where j.state<>'SUPERSEDED'
          order by j.created_at desc,j.id limit 200`,
      ),
    ]).catch(() => {
      throw unavailable();
    });
    return generationDashboard.parse({
      health: status.rows[0],
      sources: sources.rows,
      ...(query?.view
        ? { jobs: jobs.rows[0].jobs, catalog: jobs.rows[0].catalog }
        : { jobs: jobs.rows }),
    });
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async detail(@Param('id', { schema: z.uuid() }) id: string) {
    const [row] = (
      await this.db.execute(
        sql`select ${summary},j.draft,j.report,coalesce(j.input->>'prompt','수정 후 재검수') as prompt,j.parent,
        ${repairable} as "canRepair",coalesce(j.report->'repairs','[]'::jsonb) as repairs,
        (${missedReview} or (j.input->>'recoverReview'='true' and (j.report is null or j.state='PASSED'))) is true as "recoverReview",
        ${generationAttachments} as attachments
        ${from} where j.id=${id}
          and not exists (select 1 from rastra_changes c where c.target=j.id and c.action='delete')`,
      )
    ).rows;
    if (!row) throw new NotFoundException();
    return generationDetail.parse(row);
  }
  @Post()
  @HttpCode(202)
  async command(
    @Body({ schema: generationAction }) body: GenerationAction,
    @User() user: CurrentUser,
  ) {
    const digest = createHash('sha256')
      .update(JSON.stringify(body))
      .digest('hex');
    const id =
      body.action === 'publish' ||
      body.action === 'retry' ||
      body.action === 'delete'
        ? body.id
        : body.key;
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(3951306,46)`);
      const [prior] = (
        await tx.execute(
          sql`select actor,payload->>'digest' as digest from rastra_changes where id=${body.key}`,
        )
      ).rows;
      if (prior) {
        if (prior.actor !== user.id || prior.digest !== digest) throw invalid();
        return { id };
      }
      const [config] = (
        await tx.execute(sql`select s.revision,s.stopped,s.validated,${assessmentReady} as "assessmentReady",
    ${repairReady} as "repairReady",
    h.ready and h.last_seen>now()-interval '55 seconds' as online,
    (select count(*) from rastra_jobs where created_at>=date_trunc('day',now(),'Asia/Seoul') and input->>'mode' is distinct from 'editorial')<s.daily_jobs as capacity
    from rastra_settings s cross join rastra_health h for update of s`)
      ).rows;
      if (!config) throw unavailable();
      if (body.action === 'delete') {
        await removeGenerated(tx, body, 'admin');
      } else if (body.action === 'settings') {
        if (body.revision !== config.revision) throw invalid();
        if (
          body.publishing &&
          (!body.automatic ||
            !Array.isArray(config.validated) ||
            !config.validated.length)
        )
          throw new UnprocessableEntityException();
        await tx.execute(
          sql`update rastra_settings set automatic=${body.automatic},publishing=${body.publishing},stopped=${body.stopped},updated_by=${user.id},updated_at=now(),revision=revision+1 where singleton`,
        );
      } else {
        if (config.stopped) throw invalid();
        if (
          body.action === 'create' ||
          body.action === 'revise' ||
          body.action === 'repair'
        ) {
          if (!config.online || !config.capacity) throw unavailable();
          if (body.action === 'repair' && !config.repairReady)
            throw unavailable();
          if (
            !config.assessmentReady &&
            body.action === 'create' &&
            body.assessment
          ) {
            throw unavailable();
          }
          if (!config.assessmentReady && body.action === 'revise') {
            const [typed] = (
              await tx.execute(
                sql`select id from rastra_jobs where id=${body.id} and draft->>'assessment' is not null`,
              )
            ).rows;
            if (typed) throw unavailable();
          }
          await enqueue(tx, body, user.id, Number(config.revision));
        } else {
          await queuePublication(tx, body, 'admin');
        }
      }
      const audit =
        body.action === 'settings'
          ? { ...body, digest }
          : body.action === 'delete'
            ? { state: body.state, digest }
            : { digest };
      await tx.execute(
        sql`insert into rastra_changes(id,actor,action,target,payload) values(${body.key},${user.id},${body.action},${id},${JSON.stringify(audit)}::jsonb)`,
      );
      return { id };
    });
  }
}

export async function queuePublication(
  tx: Transaction,
  body: Extract<GenerationAction, { action: 'publish' | 'retry' }>,
  access: 'admin' | 'trial',
) {
  const permitted = access === 'admin' ? sql`true` : trialManageable;
  if (body.action === 'publish') {
    // 완료된 검수 결과에만 공개를 예약한다. 목록 반영은 기존 자료 검증 작업자가 처리한다.
    const saved =
      await tx.execute(sql`update rastra_jobs j set state='READY',manual=true,updated_at=now()
      where j.id=${body.id} and ${permitted} and j.state='PASSED' and j.package is not null and j.publication is null
      and j.report->'duplicate'->>'status'='CLEAR' and j.snapshot=(select stamp from rastra_snapshot)
      and not exists (select 1 from rastra_jobs x where x.fingerprint=j.fingerprint and x.id<>j.id and x.state in ('READY','PREPARING','PUBLISHED')) returning id`);
    if (!saved.rows.length) throw invalid();
  } else {
    const saved =
      await tx.execute(sql`update public.problem_versions v set state='PREPARING',failure=null,lease=null,lease_until=null
      from rastra_jobs j where j.id=${body.id} and ${permitted} and j.publication=v.id and j.state='PREPARING' and v.state='FAILED'
      and v.problem_id='rastra-'||j.id::text and v.details->>'origin'='rastra'
      and j.snapshot=(select stamp from rastra_snapshot) returning v.id`);
    if (!saved.rows.length) throw invalid();
  }
}

// 공개판과 기존 응시는 그대로 둔다. 공개 중단과 관리자 목록 제거, 감사 기록은 한 번에 확정한다.
export async function removeGenerated(
  tx: Transaction,
  { id, state }: Extract<GenerationAction, { action: 'delete' }>,
  access: 'admin' | 'trial',
) {
  const permitted = access === 'admin' ? sql`true` : trialManageable;
  if (state === 'PUBLISHED') {
    const [previous] = (
      await tx.execute(sql`select stamp from rastra_snapshot`)
    ).rows;
    if (typeof previous?.stamp !== 'string') throw unavailable();
    const unlisted =
      await tx.execute(sql`update public.problems p set listed=false
      from rastra_jobs j join public.problem_versions v on v.id=j.publication
      where j.id=${id} and ${permitted} and j.state='PUBLISHED' and v.state='PUBLISHED'
        and v.problem_id='rastra-'||j.id::text and v.details->>'origin'='rastra'
        and p.id=v.problem_id and p.current_version_id=v.id and p.listed
      returning p.id`);
    if (unlisted.rows.length !== 1) throw invalid();
    // 목록에서 한 건만 빠졌으므로 바로 직전 목록으로 검수한 다른 작업의 유효성을 유지한다.
    await tx.execute(sql`update rastra_jobs set snapshot=(select stamp from rastra_snapshot)
      where state in ('PASSED','READY','PREPARING') and snapshot=${previous.stamp}`);
  }

  // 이전 버전과 같은 비활성 상태로 옮기며 삭제 사유와 시각은 rastra_changes에 남긴다.
  const matches =
    state === 'UPLOAD_FAILED'
      ? sql`j.state='PREPARING' and exists (
        select 1 from public.problem_versions v where v.id=j.publication
          and v.state='FAILED' and v.problem_id='rastra-'||j.id::text
          and v.details->>'origin'='rastra')`
      : state === 'PUBLISHED'
        ? sql`j.state='PUBLISHED' and j.publication is not null`
        : sql`j.state=${state} and j.state in ('HOLD','FAILED','PASSED') and j.publication is null`;
  const removed =
    await tx.execute(sql`update rastra_jobs j set state='SUPERSEDED'
    where j.id=${id} and ${permitted} and j.lease is null and ${matches} returning j.id`);
  if (removed.rows.length !== 1) throw invalid();
}

export async function enqueue(
  tx: Transaction,
  body: Extract<GenerationAction, { action: 'create' | 'revise' | 'repair' }>,
  actor: string,
  revision: number,
) {
  if (
    /(?:-----BEGIN .*PRIVATE KEY|(?:api[_ -]?key|비밀번호|password|secret|access_token)\s*[:=]|bearer\s+[a-z0-9._/-]{8,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|01[016789][- ]?\d{3,4}[- ]?\d{4})/i.test(
      JSON.stringify(body),
    )
  )
    throw new UnprocessableEntityException();
  if (body.action === 'create') {
    const { prompt, kind, level, ids, assessment } = body;
    if (
      assessment &&
      kind !== 'auto' &&
      !(assessment === 'professional' && kind === 'audit')
    ) {
      throw new UnprocessableEntityException();
    }
    const refs = sql`array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)`;
    const saved =
      await tx.execute(sql`insert into rastra_jobs(id,actor,config,input,versions)
   select ${body.key},${actor},${revision},${JSON.stringify({ prompt, kind, level, ids, assessment, mode: 'raon' })}::jsonb,${refs}
   where (select count(*) from rastra_sources s join rastra_catalog c using(version) where c.eligible and s.state='SELECTED' and c.version=any(${refs}))=${ids.length} returning id`);
    if (!saved.rows.length) throw invalid();
  } else if (body.action === 'repair') {
    // 수동 편집본에서도 최초 요청을 찾는다. 수정 중단에 대비해 직전 검수본을 새 버전에 복사한다.
    const saved = await tx.execute(sql`with recursive lineage as (
      select id,parent,input from rastra_jobs where id=${body.id}
      union all select p.id,p.parent,p.input from rastra_jobs p join lineage l on l.parent=p.id
      where l.input->>'prompt' is null
    ), prior as (
      update rastra_jobs j set state='SUPERSEDED'
      where j.id=${body.id} and ${repairable}
        and (j.report is not null or ${reviewRecoveryReady})
      returning j.id,j.revision,j.versions,j.draft,j.report
    )
    insert into rastra_jobs(id,actor,config,input,parent,revision,versions,draft,report)
    select ${body.key},${actor},${revision},jsonb_strip_nulls(jsonb_build_object(
      'mode','repair','assessment',draft->>'assessment','recoverReview',report is null,
      'prompt',coalesce((select input->>'prompt' from lineage where input->>'prompt' is not null limit 1),
        draft->'candidate'->>'title'))),id,revision+1,versions,draft,report-'repairs'
    from prior returning id`);
    if (!saved.rows.length) throw invalid();
  } else {
    const saved =
      await tx.execute(sql`with prior as (update rastra_jobs set state='SUPERSEDED' where id=${body.id}
   and state in ('HOLD','PASSED') and draft is not null returning id,revision,versions,draft)
   insert into rastra_jobs(id,actor,config,input,parent,revision,versions)
   select ${body.key},${actor},${revision},${JSON.stringify({ changes: body.changes })}::jsonb || jsonb_strip_nulls(jsonb_build_object('assessment',draft->>'assessment')),id,revision+1,versions from prior returning id`);
    if (!saved.rows.length) throw invalid();
  }
}
