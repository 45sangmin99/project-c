import { checkTransfer } from './workspace-evidence.js';
import { codeWithRaon, type RaonUsage } from '@project-c/contracts/raon';
import { ideInput } from '@project-c/contracts';
import { hasMask, redactText } from '@project-c/contracts/observation';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  type WorkspaceBatch,
  type WorkspaceManifest,
  workspaceBatch,
  workspaceHeartbeat,
  workspaceManifest,
  workspaceObjects,
} from '@project-c/contracts';
import { workspaces as w } from '@project-c/database';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  codingRequest,
  modelBody,
  readGateway,
  relayModel,
} from './model-relay.js';
import { podSettings } from './pod-spec.js';
import { trialCall } from './trial-budget.js';
import { WorkspaceEvents } from './workspace-events.js';
import { type Attempt, fail, isWorking } from './workspace-policy.js';
import { WorkspaceStorage, sizeOf } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';

const idSchema = z.uuid();
type HeadersMap = Record<string, string | undefined>;
function canStore(a: Attempt): void {
  if (!a.startedAt || !['RUNNING', 'SAVING', 'SUBMITTING'].includes(a.state)) {
    fail('FORBIDDEN', '지금은 파일을 저장할 수 없습니다.', 403);
  }
}

@ApiExcludeController()
@Controller('internal/v1/attempts/:id')
export class CollectorController {
  constructor(
    private readonly store: WorkspaceStore,
    private readonly files: WorkspaceStorage,
    private readonly events: WorkspaceEvents,
  ) {}
  private authenticate(id: string, headers: HeadersMap): Promise<Attempt> {
    return this.store.collector(
      id,
      headers['x-task-id'],
      headers.authorization,
    );
  }

  @Post('ide')
  @HttpCode(200)
  async ide(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
    @Body({ schema: ideInput }) body: z.infer<typeof ideInput>,
  ) {
    const a = await this.authenticate(id, headers);
    // 체험의 유일한 AI 경로는 아래의 예산을 적용하는 Pi 중계다.
    if (a.guestId || !isWorking(a) || a.provider !== 'raon') {
      fail('STATE', '진행 중인 응시에서만 사용할 수 있습니다.', 403);
    }
    const key = process.env.RAON_API_KEY;
    if (!key) fail('MODEL', '라온 설정을 확인해 주세요.', 503);
    // 이전 실행기나 임의 요청이 원문을 보내도 API 경계에서 같은 필터를 다시 거친다.
    const question = redactText(body.question);
    if (!question?.trim())
      fail('INPUT', '민감한 내용을 제외하고 질문해 주세요.', 400);
    const history = body.history.flatMap(({ role, content }) => {
      const text = redactText(content);
      return text ? [{ role, content: text }] : [];
    });
    const locked = new Set<string>();
    const files = body.files.flatMap((file) => {
      const text = redactText(file.text);
      const editable =
        file.editable && text !== null && text === file.text && !hasMask(text);
      if (!editable) locked.add(file.name);
      return text === null ? [] : [{ name: file.name, text, editable }];
    });
    const input = { question, history, files };
    checkTransfer(
      input,
      body.files.map((f) => f.name),
    );
    let usage: RaonUsage | undefined;
    const result = await codeWithRaon(
      input,
      key,
      AbortSignal.timeout(55000),
      (value) => {
        usage = value;
      },
    );
    const reply = redactText(result.reply);
    if (
      !reply ||
      result.edits.some((file) => locked.has(file.name) || hasMask(file.text))
    )
      fail('MODEL', '가린 내용을 포함한 수정은 적용할 수 없습니다.', 422);
    const output = { reply, edits: result.edits };
    checkTransfer(
      output,
      output.edits.map((f) => f.name),
    );
    return { ...output, ...(usage ? { usage } : {}) };
  }

  // Pi가 모델을 부르는 길이다. 응시 중에만 열고 키는 이 서버를 떠나지 않는다.
  @Post('model/*path')
  async model(
    @Param('id', { schema: idSchema }) id: string,
    @Param('path') path: string | string[],
    @Headers() headers: HeadersMap,
    @Body({ schema: modelBody }) body: z.infer<typeof modelBody>,
    @Res() response: Response,
  ): Promise<void> {
    const a = await this.authenticate(id, headers);
    if (!isWorking(a) || a.provider !== 'pi')
      fail('STATE', '진행 중인 응시에서만 사용할 수 있습니다.', 403);
    const task = await this.store.task(a);
    const settings = podSettings.parse(task.podSpec);
    if (!settings.pi) fail('MODEL', 'Pi 설정을 확인해 주세요.', 503);
    if (!settings.pi.models.some((m) => m.id === a.model))
      fail('MODEL', '등록된 모델만 사용할 수 있습니다.', 403);
    const callId = idSchema.safeParse(headers['x-sphinx-call']);
    const { gateway, ...call } = a.guestId
      ? trialCall(a, settings, body)
      : {
          gateway: readGateway(),
          body:
            settings.pi.api === 'openai-completions' &&
            process.env.WORKSPACE_PI_MODELS
              ? codingRequest(body)
              : body,
        };
    await relayModel(
      {
        attemptId: a.id,
        model: a.model,
        api: settings.pi.api,
        path: [path].flat().join('/'),
        ...call,
        ...(callId.success ? { callId: callId.data } : {}),
      },
      response,
      gateway,
    );
  }

  @Post('event-batches')
  @HttpCode(200)
  async batch(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
    @Body({ schema: workspaceBatch }) body: WorkspaceBatch,
  ) {
    const a = await this.authenticate(id, headers);
    return this.events.receive(a, body);
  }

  @Post('heartbeat')
  @HttpCode(200)
  async heartbeat(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
    @Body({ schema: workspaceHeartbeat })
    body: z.infer<typeof workspaceHeartbeat>,
  ) {
    const a = await this.authenticate(id, headers);
    const [row] = await this.store.db
      .update(w)
      .set({
        heartbeatAt: new Date(),
        backupErrorAt:
          body.backup === 'failed'
            ? sql`coalesce(${w.backupErrorAt},now())`
            : body.backup === 'ok'
              ? null
              : undefined,
        lastSequence: sql`greatest(${w.lastSequence},${body.sequence})`,
        lastBatch: sql`greatest(${w.lastBatch},${body.batchNumber})`,
      })
      .where(
        and(eq(w.id, id), eq(w.generation, a.generation), isNull(w.endedAt)),
      )
      .returning({ id: w.id });
    if (!row) fail('STALE', '이전 환경입니다.', 403);
    // ACK를 받지 못한 묶음이 디스크에 남아 있다면 같은 번호로 재전송하게 한다.
    const missing = await this.events.gaps({
      ...a,
      lastSequence: Math.max(a.lastSequence, body.sequence),
    });
    return { ok: true, missing };
  }

  @Get('restore')
  async restore(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
  ) {
    const a = await this.authenticate(id, headers);
    if (!a.startedAt) fail('NOT_STARTED', '문제가 시작되지 않았습니다.', 403);
    return this.files.restore(a);
  }

  @Post('download-urls')
  @HttpCode(200)
  async download(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
    @Body({ schema: workspaceObjects }) body: z.infer<typeof workspaceObjects>,
  ) {
    const a = await this.authenticate(id, headers);
    if (!a.startedAt) fail('NOT_STARTED', '문제가 시작되지 않았습니다.', 403);
    return this.files.downloads(a, body.hashes);
  }
  @Post('upload-urls')
  @HttpCode(200)
  async upload(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
    @Body({ schema: workspaceObjects }) body: z.infer<typeof workspaceObjects>,
  ) {
    const a = await this.authenticate(id, headers);
    canStore(a);
    return this.files.uploads(a.id, body.hashes);
  }
  @Post('checkpoint')
  @HttpCode(200)
  async checkpoint(
    @Param('id', { schema: idSchema }) id: string,
    @Headers() headers: HeadersMap,
    @Body({ schema: workspaceManifest }) body: WorkspaceManifest,
  ) {
    const a = await this.authenticate(id, headers);
    canStore(a);
    const key = await this.files.checkpoint(a, body);
    const valid = sizeOf(body) <= a.submissionLimit;
    const [updated] = await this.store.db
      .update(w)
      .set({
        previousCheckpoint: sql`case when ${w.lastCheckpoint} is distinct from ${key} then ${w.lastCheckpoint} else ${w.previousCheckpoint} end`,
        lastCheckpoint: key,
        lastValid: valid ? key : undefined,
        lastValidAt: valid ? new Date() : undefined,
        heartbeatAt: new Date(),
        backupErrorAt: null,
      })
      .where(
        and(
          eq(w.id, id),
          eq(w.generation, a.generation),
          isNull(w.endedAt),
          eq(w.taskId, headers['x-task-id'] ?? ''),
        ),
      )
      .returning({ savedAt: w.lastValidAt });
    if (!updated) fail('STALE', '다른 환경으로 교체됐습니다.', 403);
    return { valid, savedAt: updated.savedAt?.toISOString() };
  }
}
