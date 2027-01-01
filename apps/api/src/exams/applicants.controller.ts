import {
  applicantSearchSchema,
  applicationSections,
  createRecordMatcher,
  type ApplicantMatches,
  type ApplicantSearch,
} from '@project-c/contracts';
import { createHash } from 'node:crypto';
import {
  Logger,
  BadRequestException,
  Body,
  Req,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type Database,
  applications as people,
  hiringEvents as events,
  hiringTrials as trials,
  hiringEntries,
  openings as jobs,
} from '@project-c/database';
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Request } from 'express';
import { DATABASE } from '../database/database.module.js';
import { User, UserGuard } from '../identity/user.guard.js';
import type { CurrentUser } from '../identity/access-token.js';
import { authorize, type Tx } from './recruiting-access.js';
import { readRows } from './applicant-input.js';

const path = { schema: z.strictObject({ org: z.uuid(), jobId: z.uuid() }) };
type Scope = z.infer<typeof path.schema>;
const personIds = z
  .array(z.uuid().toLowerCase())
  .min(1)
  .max(5000)
  .refine((ids) => new Set(ids).size === ids.length);
const memoGroup = z.strictObject({
  personIds,
  text: z.string().trim().min(1).max(1000),
});
const assessmentMove = z
  .strictObject({
    from: z.literal('서류'),
    to: z.literal('AI 평가'),
    personIds,
    memo: memoGroup.optional(),
    remainingMemo: memoGroup.optional(),
  })
  .superRefine(({ personIds: ids, memo, remainingMemo }, ctx) => {
    const selected = new Set(ids);
    if (memo?.personIds.some((id) => !selected.has(id)))
      ctx.addIssue({
        code: 'custom',
        path: ['memo', 'personIds'],
        message: '메모 대상은 이동 명단에 포함되어야 합니다.',
      });
    if (remainingMemo?.personIds.some((id) => selected.has(id)))
      ctx.addIssue({
        code: 'custom',
        path: ['remainingMemo', 'personIds'],
        message: '서류에 남는 메모 대상과 이동 명단이 겹칩니다.',
      });
  });

const versionedApplicants = z
  .array(
    z.strictObject({
      id: z.uuid().toLowerCase(),
      revision: z.int().nonnegative(),
    }),
  )
  .max(5000);
const splitMove = z
  .strictObject({
    from: z.literal('서류'),
    to: z.literal('면접 및 AI 평가'),
    interview: versionedApplicants.min(1),
    assessment: versionedApplicants.min(1),
    remaining: versionedApplicants,
  })
  .refine(({ interview, assessment, remaining }) => {
    const snapshot = [...interview, ...assessment, ...remaining];
    return new Set(snapshot.map((p) => p.id)).size === snapshot.length;
  }, '대상 명단이 중복됩니다.');
const move = z.discriminatedUnion('to', [assessmentMove, splitMove]);

// 공고 잠금 이후 서류 전형 전체를 비교한다. 잔류자도 검토·메일 대상이므로 변경되면 일괄 취소한다.
async function splitScreening(
  tx: Tx,
  jobId: string,
  authorId: string,
  input: z.infer<typeof splitMove>,
) {
  const snapshot = new Map(
    [...input.interview, ...input.assessment, ...input.remaining].map((p) => [
      p.id,
      p.revision,
    ]),
  );
  const interview = new Set(input.interview.map((p) => p.id));
  const scope = and(eq(people.jobId, jobId), eq(people.stage, '서류'));
  const current = await tx
    .select({
      id: people.id,
      revision: people.revision,
      invite: people.inviteId,
      trial: trials.personId,
      entry: hiringEntries.personId,
    })
    .from(people)
    .leftJoin(trials, eq(trials.personId, people.id))
    .leftJoin(hiringEntries, eq(hiringEntries.personId, people.id))
    .where(scope)
    .orderBy(people.id)
    .limit(snapshot.size + 1)
    .for('update', { of: people });
  if (
    current.length !== snapshot.size ||
    current.some(
      (p) =>
        snapshot.get(p.id) !== p.revision ||
        (interview.has(p.id) && (p.invite || p.trial || p.entry)),
    )
  ) {
    throw new ConflictException(
      '서류 명단이나 평가 연결이 변경됐습니다. 다시 확인해 주세요.',
    );
  }
  const ids = [...interview, ...input.assessment.map((p) => p.id)];
  const changed = await tx
    .update(people)
    .set({
      stage: sql`case when ${inArray(people.id, [...interview])} then '면접' else 'AI 평가' end`,
      revision: sql`${people.revision}+1`,
    })
    .where(and(scope, inArray(people.id, ids)))
    .returning({ personId: people.id, stage: people.stage });
  if (changed.length !== ids.length) throw new ConflictException();
  await tx.insert(events).values(
    changed.map(({ personId, stage }) => ({
      personId,
      authorId,
      message: '서류 → ' + stage,
    })),
  );
  return { moved: changed.length };
}

function snapshotSchema(minItems: number) {
  return {
    type: 'array',
    minItems,
    maxItems: 5000,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'revision'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        revision: { type: 'integer', minimum: 0 },
      },
    },
  };
}

function memoSchema(description: string) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['personIds', 'text'],
    properties: {
      personIds: {
        type: 'array',
        description,
        minItems: 1,
        maxItems: 5000,
        uniqueItems: true,
        items: { type: 'string', format: 'uuid' },
      },
      text: { type: 'string', minLength: 1, maxLength: 1000 },
    },
  };
}

// 전형 변경과 같은 트랜잭션 안에서 메모를 붙인다. 이동자는 전형 변경 때 버전을 올린다.
async function appendScreeningMemo(
  tx: Tx,
  jobId: string,
  authorId: string,
  group: z.infer<typeof memoGroup>,
  moving: boolean,
) {
  const rows = await tx
    .select({ id: people.id, memo: people.memo })
    .from(people)
    .where(
      and(
        eq(people.jobId, jobId),
        eq(people.stage, '서류'),
        inArray(people.id, group.personIds),
      ),
    )
    .orderBy(people.id)
    .for('update');
  if (rows.length !== group.personIds.length) throw new ConflictException();
  const lines = [
    ...new Set(
      group.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  const changes = rows.flatMap((row) => {
    const existing = new Set(
      row.memo.split(/\r?\n/).map((line) => line.trim()),
    );
    const extra = lines.filter((line) => !existing.has(line));
    return extra.length ? [{ id: row.id, text: extra.join('\n') }] : [];
  });
  if (!changes.length) return;
  const values = sql.join(
    changes.map((row) => sql`(${row.id}::uuid, ${row.text}::text)`),
    sql`, `,
  );
  await tx
    .update(people)
    .set({
      memo: sql`concat_ws(chr(10), nullif(${people.memo}, ''), addition.body)`,
      revision: moving ? undefined : sql`${people.revision}+1`,
    })
    .from(sql`(values ${values}) as addition(person_id, body)`)
    .where(
      and(
        eq(people.jobId, jobId),
        eq(people.stage, '서류'),
        eq(people.id, sql`addition.person_id`),
      ),
    );
  await tx
    .insert(events)
    .values(
      changes.map(({ id }) => ({
        personId: id,
        authorId,
        message: '메모 추가',
      })),
    );
}

const confirmation = z
  .strictObject({
    count: z.int().positive(),
    snapshot: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .optional();
const removal = z.discriminatedUnion('scope', [
  z.strictObject({ scope: z.literal('all'), confirmation }),
  z.strictObject({
    scope: z.literal('selected'),
    personIds,
    confirmation,
  }),
]);
const marker = { name: 'X-Sphinx-Request', required: true, example: 'hiring' };
const csvExample =
  '이름,이메일,지원 직무,서류 평가 점수\n김민준,minjun@example.com,백엔드,87';
async function access(
  tx: Tx,
  { org, jobId }: Scope,
  user: string,
  write: boolean,
) {
  await authorize(tx, user, org);
  const [job] = await tx
    .select({
      closed: jobs.closed,
      stages: jobs.stages,
      revision: jobs.revision,
    })
    .from(jobs)
    .where(and(eq(jobs.organizationId, org), eq(jobs.id, jobId)))
    .for(write ? 'update' : 'share');
  if (!job) throw new NotFoundException();
  if (write && job.closed) throw new ConflictException('마감된 공고입니다.');
  return job;
}

@UseGuards(UserGuard)
@ApiTags('채용 관리 · 지원자')
@ApiCookieAuth('session')
@ApiParam({ name: 'org', type: String, format: 'uuid' })
@ApiParam({ name: 'jobId', type: String, format: 'uuid' })
@ApiResponse({ status: 400, description: '요청 형식 오류' })
@ApiResponse({ status: 401, description: '로그인 필요' })
@ApiResponse({ status: 403, description: '요청 헤더 확인' })
@ApiResponse({
  status: 404,
  description: '기업 소속 또는 공고를 확인할 수 없음',
})
@ApiResponse({ status: 409, description: '마감, 전형 충돌 또는 중복 등록' })
@ApiResponse({ status: 413, description: '1 MiB 초과' })
@ApiResponse({ status: 415, description: '지원하지 않는 형식' })
@Controller('company/recruiting/:org/jobs/:jobId/applicants')
export class ApplicantsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get(':personId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '지원자 상세에서 지원서 본문 조회' })
  async application(
    @User() user: CurrentUser,
    @Param({ schema: path.schema.extend({ personId: z.uuid() }) })
    scope: Scope & { personId: string },
  ) {
    return this.db.transaction(async (tx) => {
      await access(tx, scope, user.id, false);
      const [row] = await tx
        .select({
          applicationText: people.applicationText,
          profile: people.profile,
        })
        .from(people)
        .where(
          and(eq(people.jobId, scope.jobId), eq(people.id, scope.personId)),
        );
      if (!row) throw new NotFoundException();
      return row.profile ? row : { applicationText: row.applicationText };
    });
  }

  @Get()
  @ApiOperation({ summary: '기업 구성원 · 지원자 목록 조회' })
  @ApiQuery({
    name: 'after',
    required: false,
    type: String,
    description: '직전 응답의 next',
  })
  @ApiResponse({
    status: 200,
    description: 'UUID 순으로 최대 200명. 마지막 페이지는 next=null',
    schema: {
      type: 'object',
      required: ['items', 'next'],
      properties: {
        next: { type: 'string', format: 'uuid', nullable: true },
        items: {
          type: 'array',
          maxItems: 200,
          items: {
            type: 'object',
            required: [
              'id',
              'name',
              'email',
              'position',
              'screeningScore',
              'stage',
            ],
            properties: {
              id: { type: 'string', format: 'uuid' },
              name: { type: 'string' },
              email: { type: 'string' },
              position: { type: 'string' },
              screeningScore: {
                type: 'integer',
                nullable: true,
                minimum: 0,
                maximum: 100,
              },
              stage: { type: 'string' },
            },
          },
        },
      },
      example: {
        items: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            name: '김민준',
            email: 'minjun@example.com',
            position: '백엔드',
            screeningScore: 87,
            stage: '서류',
          },
        ],
        next: null,
      },
    },
  })
  async list(
    @User() user: CurrentUser,
    @Param(path) scope: Scope,
    @Query({ schema: z.strictObject({ after: z.uuid().optional() }) })
    query: { after?: string },
  ) {
    return this.db.transaction(async (tx) => {
      await access(tx, scope, user.id, false);
      const rows = await tx
        .select({
          id: people.id,
          name: people.name,
          email: people.email,
          position: people.position,
          screeningScore: people.screeningScore,
          stage: people.stage,
        })
        .from(people)
        .where(
          and(
            eq(people.jobId, scope.jobId),
            query.after ? gt(people.id, query.after) : undefined,
          ),
        )
        .orderBy(people.id)
        .limit(201);
      return {
        items: rows.slice(0, 200),
        next: rows.length > 200 ? rows[199].id : null,
      };
    });
  }

  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiHeader(marker)
  @ApiOperation({
    summary: '지원서 원문에서 요청한 업무 경험을 검색하고 지원 건 ID만 반환',
  })
  async search(
    @User() user: CurrentUser,
    @Param(path) scope: Scope,
    @Headers('x-sphinx-request') header: string | undefined,
    @Body({ schema: applicantSearchSchema }) input: ApplicantSearch,
  ): Promise<ApplicantMatches> {
    if (header !== 'hiring') {
      throw new ForbiddenException();
    }
    const records = await this.db.transaction(async (tx) => {
      await access(tx, scope, user.id, false);
      return tx
        .select({
          id: people.id,
          applicationText: people.applicationText,
          profile: sql<unknown>`jsonb_build_object('rows', ${people.profile}->'rows')`,
        })
        .from(people)
        .where(
          and(
            eq(people.jobId, scope.jobId),
            input.after ? gt(people.id, input.after) : undefined,
          ),
        )
        .orderBy(people.id)
        .limit(1001);
    });
    const match = createRecordMatcher(input.filter);
    const matches: string[] = [];
    const missing: string[] = [];
    for (const row of records.slice(0, 1000)) {
      const lines = applicationSections(row.profile, row.applicationText);
      if (!lines.length) {
        missing.push(row.id);
      } else if (match(lines).matched) {
        matches.push(row.id);
      }
    }
    return {
      matches,
      missing,
      next: records.length > 1000 ? records[999].id : null,
    };
  }

  @Post('imports')
  @HttpCode(200)
  @ApiHeader(marker)
  @ApiQuery({ name: 'dryRun', required: true, enum: ['true', 'false'] })
  @ApiOperation({
    summary: '기업 구성원 · 지원자 등록 또는 미리보기',
    description:
      '최대 5,000건. 오류가 있으면 전체 취소. row는 헤더 제외 1부터 시작.',
    requestBody: {
      required: true,
      content: {
        'text/csv': { schema: { type: 'string', example: csvExample } },
        'application/json': {
          schema: {
            type: 'array',
            minItems: 1,
            maxItems: 5000,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'email', 'position', 'screeningScore'],
              properties: {
                name: { type: 'string', maxLength: 80 },
                email: { type: 'string', format: 'email' },
                position: { type: 'string', maxLength: 80 },
                screeningScore: { type: 'integer', minimum: 0, maximum: 100 },
                applicationText: { type: 'string', maxLength: 12000 },
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '검증 결과 또는 저장 건수',
    schema: {
      type: 'object',
      required: ['total', 'inserted', 'errorCount', 'errors', 'sample'],
      properties: {
        total: { type: 'integer' },
        inserted: { type: 'integer' },
        errorCount: { type: 'integer' },
        errors: {
          type: 'array',
          maxItems: 50,
          items: {
            type: 'object',
            required: ['row', 'field'],
            properties: {
              row: { type: 'integer', minimum: 1 },
              field: { type: 'string' },
            },
          },
        },
        sample: {
          type: 'array',
          maxItems: 3,
          items: {
            type: 'object',
            required: ['name', 'position', 'screeningScore'],
            properties: {
              name: { type: 'string' },
              position: { type: 'string' },
              screeningScore: { type: 'integer' },
            },
          },
        },
      },
      example: {
        total: 1,
        inserted: 0,
        errorCount: 0,
        errors: [],
        sample: [{ name: '김민준', position: '백엔드', screeningScore: 87 }],
      },
    },
  })
  async upload(
    @User() user: CurrentUser,
    @Param(path) scope: Scope,
    @Query({ schema: z.strictObject({ dryRun: z.enum(['true', 'false']) }) })
    query: { dryRun: string },
    @Headers('x-sphinx-request') mark: string,
    @Headers('content-type') type: string,
    @Req() req: Request,
  ) {
    if (mark !== 'hiring') throw new ForbiddenException();
    return this.db.transaction(async (tx) => {
      const job = await access(tx, scope, user.id, true);
      if (job.stages[0] !== '서류')
        throw new ConflictException('첫 전형이 서류인 공고만 지원합니다.');
      const { rows, sourceRows, errors, total } = readRows(type, req.body);
      const existing = new Set(
        (
          await tx
            .select({ email: people.email })
            .from(people)
            .where(
              and(
                eq(people.jobId, scope.jobId),
                inArray(
                  sql`lower(${people.email})`,
                  rows.map((r) => r.email),
                ),
              ),
            )
        ).map((p) => p.email.toLowerCase()),
      );
      for (const [email, row] of sourceRows) {
        if (existing.has(email)) errors.push({ row, field: 'existing' });
      }
      const report = {
        total,
        inserted: 0,
        errorCount: errors.length,
        errors: errors.sort((a, b) => a.row - b.row).slice(0, 50),
        sample: rows.slice(0, 3).map(({ name, position, screeningScore }) => ({
          name,
          position,
          screeningScore,
        })),
      };
      if (query.dryRun === 'true') return report;
      if (errors.length) {
        if (existing.size) throw new ConflictException(report);
        throw new BadRequestException(report);
      }
      const added = await tx
        .insert(people)
        .values(
          rows.map((row) => ({ ...row, jobId: scope.jobId, stage: '서류' })),
        )
        .onConflictDoNothing()
        .returning({ personId: people.id });
      if (added.length !== total) throw new ConflictException();
      await tx.insert(events).values(
        added.map(({ personId }) => ({
          personId,
          authorId: user.id,
          message: '지원자 일괄 등록 · 서류',
        })),
      );
      return { ...report, inserted: added.length };
    });
  }

  @Patch()
  @ApiHeader(marker)
  @ApiOperation({
    summary:
      '기업 구성원 · 서류 지원자를 AI 평가 또는 면접과 AI 평가로 분리 이동',
    description:
      '초대 메일은 발송하지 않음. AI 평가 이동 시 지정한 메모를 함께 저장합니다. 분리 이동 시 서류 전체 명단과 버전을 확인하고 면접·AI 평가 이동을 함께 저장하거나 취소합니다.',
  })
  @ApiBody({
    schema: {
      oneOf: [
        {
          type: 'object',
          additionalProperties: false,
          required: ['from', 'to', 'personIds'],
          properties: {
            from: { type: 'string', enum: ['서류'] },
            to: { type: 'string', enum: ['AI 평가'] },
            personIds: {
              type: 'array',
              minItems: 1,
              maxItems: 5000,
              uniqueItems: true,
              items: { type: 'string', format: 'uuid' },
            },
            memo: memoSchema('이동 대상 중 메모를 추가할 지원자'),
            remainingMemo: memoSchema('이동하지 않고 서류에 남는 메모 대상'),
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['from', 'to', 'interview', 'assessment', 'remaining'],
          properties: {
            from: { type: 'string', enum: ['서류'] },
            to: { type: 'string', enum: ['면접 및 AI 평가'] },
            interview: snapshotSchema(1),
            assessment: snapshotSchema(1),
            remaining: snapshotSchema(0),
          },
        },
      ],
    },
  })
  @ApiResponse({
    status: 200,
    description: '이동한 인원',
    schema: {
      type: 'object',
      required: ['moved'],
      properties: { moved: { type: 'integer' } },
      example: { moved: 986 },
    },
  })
  async advance(
    @User() user: CurrentUser,
    @Param(path) scope: Scope,
    @Headers('x-sphinx-request') mark: string,
    @Body({ schema: move }) input: z.infer<typeof move>,
  ) {
    if (mark !== 'hiring') throw new ForbiddenException();
    return this.db.transaction(async (tx) => {
      const job = await access(tx, scope, user.id, true);
      if (input.to === '면접 및 AI 평가') {
        if (
          job.stages[0] !== input.from ||
          job.stages[1] !== 'AI 평가' ||
          job.stages.indexOf('면접') < 2
        ) {
          throw new ConflictException('면접과 AI 평가 전형을 확인해 주세요.');
        }
        return splitScreening(tx, scope.jobId, user.id, input);
      }
      if (job.stages[0] !== input.from || job.stages[1] !== input.to)
        throw new ConflictException();
      if (input.memo)
        await appendScreeningMemo(tx, scope.jobId, user.id, input.memo, true);
      if (input.remainingMemo)
        await appendScreeningMemo(
          tx,
          scope.jobId,
          user.id,
          input.remainingMemo,
          false,
        );
      const changed = await tx
        .update(people)
        .set({ stage: input.to, revision: sql`${people.revision}+1` })
        .where(
          and(
            eq(people.jobId, scope.jobId),
            eq(people.stage, input.from),
            inArray(people.id, input.personIds),
          ),
        )
        .returning({ personId: people.id });
      if (changed.length !== input.personIds.length)
        throw new ConflictException();
      await tx.insert(events).values(
        changed.map(({ personId }) => ({
          personId,
          authorId: user.id,
          message: '서류 → AI 평가',
        })),
      );
      return { moved: changed.length };
    });
  }

  @Post('removals')
  @HttpCode(200)
  @ApiHeader(marker)
  @ApiOperation({
    summary: '기업 구성원 · 선택 또는 전체 삭제 미리보기와 확정',
    description:
      'confirmation 생략 시 미리보기. 동일한 scope와 대상에 count 및 snapshot을 첨부하면 지원자와 활동 기록을 영구 삭제합니다. 초대 또는 체험 연결자는 보호합니다.',
  })
  @ApiBody({
    schema: {
      oneOf: ['selected', 'all'].map((scope) => ({
        type: 'object' as const,
        additionalProperties: false,
        required: scope === 'selected' ? ['scope', 'personIds'] : ['scope'],
        properties: {
          scope: { type: 'string' as const, enum: [scope] },
          ...(scope === 'selected'
            ? {
                personIds: {
                  type: 'array' as const,
                  minItems: 1,
                  maxItems: 5000,
                  uniqueItems: true,
                  items: { type: 'string' as const, format: 'uuid' },
                },
              }
            : {}),
          confirmation: {
            type: 'object' as const,
            additionalProperties: false,
            required: ['count', 'snapshot'],
            properties: {
              count: { type: 'integer' as const, minimum: 1 },
              snapshot: { type: 'string' as const, pattern: '^[a-f0-9]{64}$' },
            },
          },
        },
      })),
    },
  })
  @ApiResponse({
    status: 200,
    description: '대상 수, 보호 수, 삭제 가능 수, 확인값, 실제 삭제 수',
    schema: {
      type: 'object',
      required: ['total', 'protected', 'count', 'snapshot', 'deleted'],
      properties: {
        total: { type: 'integer' },
        protected: { type: 'integer' },
        count: { type: 'integer' },
        snapshot: { type: 'string' },
        deleted: { type: 'integer' },
      },
    },
  })
  async remove(
    @User() user: CurrentUser,
    @Param(path) scope: Scope,
    @Headers('x-sphinx-request') mark: string,
    @Query({ schema: z.strictObject({}) }) _query: Record<string, never>,
    @Body({ schema: removal }) input: z.infer<typeof removal>,
  ) {
    if (mark !== 'hiring') throw new ForbiddenException();
    const result = await this.db.transaction(async (tx) => {
      const job = await access(tx, scope, user.id, true);
      const target = and(
        eq(people.jobId, scope.jobId),
        input.scope === 'selected'
          ? inArray(people.id, input.personIds)
          : undefined,
      );
      // 잠금 이후 연결을 다시 조회해 신규 초대와 삭제가 엇갈리지 않도록 한다.
      const rows = await tx
        .select({
          id: people.id,
          revision: people.revision,
          invite: people.inviteId,
        })
        .from(people)
        .where(target)
        .orderBy(people.id)
        .for('update');
      if (input.scope === 'selected' && rows.length !== input.personIds.length)
        throw new ConflictException();
      const linked = new Set(
        (
          await tx
            .select({ id: trials.personId })
            .from(trials)
            .innerJoin(people, eq(people.id, trials.personId))
            .where(target)
        ).map((row) => row.id),
      );
      for (const row of await tx
        .select({ id: hiringEntries.personId })
        .from(hiringEntries)
        .innerJoin(people, eq(people.id, hiringEntries.personId))
        .where(target))
        linked.add(row.id);
      const eligible = rows.filter((row) => !row.invite && !linked.has(row.id));
      const count = eligible.length;
      const snapshot = createHash('sha256')
        .update(
          JSON.stringify([
            scope.org,
            scope.jobId,
            user.id,
            input.scope,
            job.revision,
            rows,
            eligible.map((p) => p.id),
          ]),
        )
        .digest('hex');
      const summary = {
        total: rows.length,
        protected: rows.length - count,
        count,
        snapshot,
        deleted: 0,
      };
      if (!input.confirmation) return summary;
      if (
        input.confirmation.count !== count ||
        input.confirmation.snapshot !== snapshot
      )
        throw new ConflictException('대상이 변경되었습니다. 다시 확인하세요.');
      const ids = sql`(select value::uuid from jsonb_array_elements_text(${JSON.stringify(eligible.map((r) => r.id))}::jsonb))`;
      const allowed = and(
        eq(people.jobId, scope.jobId),
        isNull(people.inviteId),
        inArray(people.id, ids),
      );
      await tx
        .delete(events)
        .where(
          inArray(
            events.personId,
            tx.select({ id: people.id }).from(people).where(allowed),
          ),
        );
      const removed = await tx
        .delete(people)
        .where(allowed)
        .returning({ id: people.id });
      if (removed.length !== count) throw new ConflictException();
      return { ...summary, deleted: removed.length };
    });
    if (result.deleted)
      Logger.log(
        {
          action: 'applicants.removed',
          org: scope.org,
          jobId: scope.jobId,
          actor: user.id,
          scope: input.scope,
          deleted: result.deleted,
        },
        'ApplicantsController',
      );
    return result;
  }
}
