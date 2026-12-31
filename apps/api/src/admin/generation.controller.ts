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
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  generationAction,
  generationDashboard,
  generationDetail,
  type GenerationAction,
} from '@project-c/contracts';
import { type Database } from '@project-c/database';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { DATABASE } from '../database/database.module.js';
import { User, UserGuard } from '../identity/user.guard.js';
import type { CurrentUser } from '../identity/access-token.js';
import { AdminGuard } from './admin.guard.js';
import type { Transaction } from '../workspaces/workspace-store.js';

const summary = sql`j.id,coalesce(j.draft->'candidate'->>'title',left(j.input->>'prompt',80),'수정본') as title,
 case when v.state='FAILED' then 'UPLOAD_FAILED' else j.state end as state,j.revision,j.error,
 case when v.state='PUBLISHED' then v.problem_id end as published,j.created_at::text as created`;
const from = sql`from rastra_jobs j left join public.problem_versions v on j.publication=v.id`;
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
  async dashboard() {
    const [status, sources, jobs] = await Promise.all([
      this.db
        .execute(sql`select coalesce(h.ready and h.last_seen>now()-interval '55 seconds',false) as online,
    h.fault,h.indexed,s.revision,s.automatic,s.publishing,s.stopped,s.validated,s.daily_calls as "limit",
    (select count(*)::int from rastra_calls where started_at>=date_trunc('day',now(),'Asia/Seoul')) as calls
    from rastra_settings s cross join rastra_health h`),
      this.db
        .execute(sql`select c.version,c.title,s.state,(s.report->>'points')::int points,s.report from rastra_sources s
     join rastra_catalog c using(version) where c.eligible order by s.checked_at desc limit 200`),
      this.db.execute(
        sql`select ${summary} ${from} order by j.created_at desc,j.id limit 200`,
      ),
    ]).catch(() => {
      throw unavailable();
    });
    return generationDashboard.parse({
      health: status.rows[0],
      sources: sources.rows,
      jobs: jobs.rows,
    });
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async detail(@Param('id', { schema: z.uuid() }) id: string) {
    const [row] = (
      await this.db.execute(
        sql`select ${summary},j.draft,j.report,coalesce(j.input->>'prompt','수정 후 재검수') as prompt,j.parent ${from} where j.id=${id}`,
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
    const id = 'id' in body && body.action !== 'revise' ? body.id : body.key;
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
        await tx.execute(sql`select s.revision,s.stopped,s.validated,
    h.ready and h.last_seen>now()-interval '55 seconds' as online,
    (select count(*) from rastra_jobs where created_at>=date_trunc('day',now(),'Asia/Seoul') and input->>'mode' is distinct from 'editorial')<s.daily_jobs as capacity
    from rastra_settings s cross join rastra_health h for update of s`)
      ).rows;
      if (!config) throw unavailable();
      if (body.action === 'settings') {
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
        if (body.action === 'create' || body.action === 'revise') {
          if (!config.online || !config.capacity) throw unavailable();
          await enqueue(tx, body, user.id, Number(config.revision));
        } else if (body.action === 'publish') {
          // 완료된 검수 결과에만 공개를 예약한다. 목록 반영은 기존 자료 검증 작업자가 처리한다.
          const saved =
            await tx.execute(sql`update rastra_jobs j set state='READY',manual=true,updated_at=now()
      where j.id=${body.id} and j.state='PASSED' and j.package is not null and j.publication is null
      and j.report->'duplicate'->>'status'='CLEAR' and j.snapshot=(select stamp from rastra_snapshot)
      and not exists (select 1 from rastra_jobs x where x.fingerprint=j.fingerprint and x.id<>j.id and x.state in ('READY','PREPARING','PUBLISHED')) returning id`);
          if (!saved.rows.length) throw invalid();
        } else {
          const saved =
            await tx.execute(sql`update public.problem_versions v set state='PREPARING',failure=null,lease=null,lease_until=null
      from rastra_jobs j where j.id=${body.id} and j.publication=v.id and j.state='PREPARING' and v.state='FAILED' and j.snapshot=(select stamp from rastra_snapshot) returning v.id`);
          if (!saved.rows.length) throw invalid();
        }
      }
      const audit =
        body.action === 'settings' ? { ...body, digest } : { digest };
      await tx.execute(
        sql`insert into rastra_changes(id,actor,action,target,payload) values(${body.key},${user.id},${body.action},${id},${JSON.stringify(audit)}::jsonb)`,
      );
      return { id };
    });
  }
}
async function enqueue(
  tx: Transaction,
  body: Extract<GenerationAction, { action: 'create' | 'revise' }>,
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
    const { prompt, kind, level, ids } = body;
    const refs = sql`array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)`;
    const saved =
      await tx.execute(sql`insert into rastra_jobs(id,actor,config,input,versions)
   select ${body.key},${actor},${revision},${JSON.stringify({ prompt, kind, level, ids, mode: 'raon' })}::jsonb,${refs}
   where (select count(*) from rastra_sources s join rastra_catalog c using(version) where c.eligible and s.state='SELECTED' and c.version=any(${refs}))=${ids.length} returning id`);
    if (!saved.rows.length) throw invalid();
  } else {
    const saved =
      await tx.execute(sql`with prior as (update rastra_jobs set state='SUPERSEDED' where id=${body.id}
   and state in ('HOLD','PASSED') and draft is not null returning id,revision,versions)
   insert into rastra_jobs(id,actor,config,input,parent,revision,versions)
   select ${body.key},${actor},${revision},${JSON.stringify({ changes: body.changes })}::jsonb,id,revision+1,versions from prior returning id`);
    if (!saved.rows.length) throw invalid();
  }
}
