import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpException,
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
  type GenerationAction,
  type GenerationCatalogQuery,
} from '@project-c/contracts';
import type { Database } from '@project-c/database';
import { sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { DATABASE } from '../database/database.module.js';
import { User, UserGuard } from '../identity/user.guard.js';
import type { CurrentUser } from '../identity/access-token.js';
import {
  assessmentReady,
  catalogQuery,
  enqueue,
  queuePublication,
  removeGenerated,
  generationAttachments,
  summary,
  TRIAL_ADMIN_ID,
  trialManageable,
  trialStage,
} from './generation.controller.js';

const TRIAL_LIMIT = 5;
const today = sql`date_trunc('day',now(),'Asia/Seoul')`;
const config = sql`select s.revision,s.stopped,
    coalesce(h.ready and h.last_seen>now()-interval '55 seconds',false) as online,
    ${assessmentReady} as "assessmentReady",
    (select count(*)::int from rastra_jobs where actor=${TRIAL_ADMIN_ID}
      and created_at>=${today}) as calls,
    exists(select 1 from rastra_jobs where actor=${TRIAL_ADMIN_ID}
      and state in ('QUEUED','RUNNING','REVIEW')) as busy,
    ((select count(*) from rastra_jobs where created_at>=${today} and input->>'mode' is distinct from 'editorial')<s.daily_jobs
      and (select count(*)<s.daily_calls and coalesce(sum(tokens),0)<s.daily_tokens
             from rastra_calls where started_at>=${today})) as capacity
    from rastra_settings s cross join rastra_health h`;

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

// 테스트 관리자는 같은 서버 목록을 보되 원래 출제 요청과 정답은 요청한 브라우저만 읽는다.
function ownDraft(scope: string) {
  return sql`j.actor=${TRIAL_ADMIN_ID} and j.state<>'SUPERSEDED' and j.parent is null and j.batch is null
    and exists(select 1 from rastra_changes c where c.id=j.id and c.target=j.id and c.actor=j.actor
      and c.action='create' and c.payload->>'trial'=${scope})`;
}

function markTrial(row: Record<string, unknown>) {
  return {
    ...row,
    previewSource: 'raon',
    previewStage: row.previewStage ?? undefined,
  };
}

@ApiTags('테스트 관리자 출제')
@Controller('admin/generation-trial')
@UseGuards(UserGuard)
export class GenerationTrialController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private async authorize(user: CurrentUser, ticket: string) {
    if (
      process.env.SPHINX_TRIAL_GENERATION === 'false' ||
      process.env.WORKSPACE_WEB_ORIGIN !== 'https://sphinxjudge.duckdns.org' ||
      user.id !== TRIAL_ADMIN_ID ||
      !z.uuidv4().safeParse(ticket).success
    ) {
      throw new NotFoundException();
    }
    const result = await this.db
      .execute(sql`select 1 from sphinx_demo_admin.enabled e
      where e.id=${TRIAL_ADMIN_ID} and not exists(select 1 from public.identity_suspensions s
        where s.user_id=e.id and s.effective_at<=now())`);
    if (result.rows.length !== 1) throw new NotFoundException();
    return digest(ticket.toLowerCase());
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async dashboard(
    @User() user: CurrentUser,
    @Headers('x-sphinx-trial') ticket: string,
    @Query({ schema: generationCatalogQuery }) query: GenerationCatalogQuery,
  ) {
    const scope = await this.authorize(user, ticket);
    const [status, result] = await Promise.all([
      this.db.execute(config),
      this.db.execute(catalogQuery(query, ownDraft(scope))),
    ]);
    const settings = status.rows[0];
    if (!settings) throw new ServiceUnavailableException();
    const catalog = result.rows[0];
    return generationDashboard.parse({
      health: {
        preview: false,
        trialRaon: true,
        online: settings.online && settings.assessmentReady,
        assessmentReady: settings.assessmentReady,
        stopped: settings.stopped,
        indexed: 0,
        revision: 1,
        validated: [],
        automatic: false,
        publishing: false,
        fault: settings.capacity ? null : 'BUDGET',
        calls: settings.calls,
        limit: TRIAL_LIMIT,
      },
      sources: [],
      catalog: catalog.catalog,
      jobs: z.array(z.looseObject({})).parse(catalog.jobs).map(markTrial),
    });
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async detail(
    @User() user: CurrentUser,
    @Headers('x-sphinx-trial') ticket: string,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    const scope = await this.authorize(user, ticket);
    // 중복 판정만 표시한다. 대조한 미공개 문제의 키·문구·자료는 내려보내지 않는다.
    const [row] = (
      await this.db
        .execute(sql`select ${summary}, j.draft,j.input->>'prompt' as prompt,j.parent,
       ${trialStage} as "previewStage", ${generationAttachments} as attachments,
       jsonb_set(j.report,'{duplicate,matches}','[]'::jsonb) as report
       from rastra_jobs j left join public.problem_versions v on v.id=j.publication
       where j.id=${id} and ${ownDraft(scope)}`)
    ).rows;
    if (!row) throw new NotFoundException();
    return generationDetail.parse(markTrial(row));
  }

  @Post()
  @HttpCode(202)
  @Header('Cache-Control', 'private, no-store')
  async command(
    @User() user: CurrentUser,
    @Headers('x-sphinx-trial') ticket: string,
    @Body({ schema: generationAction }) body: GenerationAction,
  ) {
    const scope = await this.authorize(user, ticket);
    if (
      body.action !== 'create' &&
      body.action !== 'delete' &&
      body.action !== 'publish' &&
      body.action !== 'retry'
    )
      throw new UnprocessableEntityException();
    if (body.action === 'create' && (!body.assessment || body.ids.length))
      throw new UnprocessableEntityException();
    const id = body.action === 'create' ? body.key : body.id;
    const hash = digest(JSON.stringify(body));
    return this.db.transaction(async (tx) => {
      // 정식 출제와 같은 잠금에서 재요청, 모든 테스트 브라우저의 당일 누계와 진행 건수를 확인한다.
      await tx.execute(sql`select pg_advisory_xact_lock(3951306,46)`);
      const [prior] = (
        await tx.execute(sql`select actor,payload->>'digest' as digest,payload->>'trial' as trial
          from rastra_changes where id=${body.key}`)
      ).rows;
      if (prior) {
        if (
          prior.actor !== user.id ||
          prior.trial !== scope ||
          prior.digest !== hash
        )
          throw new ConflictException();
        return { id };
      }
      if (body.action === 'create') {
        const [status] = (await tx.execute(sql`${config} for update of s`))
          .rows;
        if (
          !status ||
          !status.online ||
          status.stopped ||
          !status.assessmentReady
        )
          throw new ServiceUnavailableException();
        if (Number(status.calls) >= TRIAL_LIMIT)
          throw new HttpException(
            '오늘의 테스트 출제 한도를 모두 사용했어요.',
            429,
          );
        if (status.busy) throw new ConflictException();
        if (!status.capacity) throw new ServiceUnavailableException();
        await enqueue(tx, body, user.id, Number(status.revision));
      } else {
        // 공유 목록에서 받은 ID도 출처와 현재 공개판을 다시 확인한 뒤 잠근다.
        const target = await tx.execute(sql`select j.id from rastra_jobs j
          where j.id=${id} and ${trialManageable} for update of j`);
        if (target.rows.length !== 1) throw new ConflictException();
        if (body.action === 'delete') {
          await removeGenerated(tx, body, 'trial');
        } else {
          const [status] = (
            await tx.execute(
              sql`select stopped from rastra_settings for update`,
            )
          ).rows;
          if (!status || status.stopped) throw new ConflictException();
          await queuePublication(tx, body, 'trial');
        }
      }
      const payload = {
        trial: scope,
        digest: hash,
        state: body.action === 'delete' ? body.state : undefined,
      };
      await tx.execute(sql`insert into rastra_changes(id,actor,action,target,payload)
        values(${body.key},${user.id},${body.action},${id},${JSON.stringify(payload)}::jsonb)`);
      return { id };
    });
  }
}
