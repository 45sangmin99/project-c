import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  trialCreate,
  workspaceConfirm,
  workspacePath,
  workspaceProblem,
  workspaceStart,
  workspaceSubmit,
  writtenInput,
  writtenQuestion,
  type TrialCreate,
  type WorkspaceStart,
  type WorkspaceSubmit,
  type WrittenInput,
  type WrittenQuestion,
} from '@project-c/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import { EventAnalysis } from './event-analysis.js';
import {
  GuestAccess,
  setGuestCookie,
  type TrialRequest,
} from './guest-access.js';
import { GuestService } from './guest.service.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceErrors } from './workspace.controller.js';
import { fail, isWorking } from './workspace-policy.js';
import { WorkspaceService } from './workspace.service.js';
import { WorkspaceStore } from './workspace-store.js';

const idSchema = z.uuid();

@ApiTags('비회원 체험')
@Controller('v1/attempts/trial')
@UseFilters(WorkspaceErrors)
@UseGuards(GuestAccess)
export class EventTrialController {
  constructor(
    private readonly guests: GuestService,
    private readonly config: WorkspaceConfig,
    private readonly service: WorkspaceService,
    private readonly store: WorkspaceStore,
    private readonly analysis: WorkspaceAnalysisService,
    private readonly evaluation: EventAnalysis,
  ) {}

  @Get('info/:problem')
  info(
    @Req() req: TrialRequest,
    @Param('problem', { schema: workspaceProblem }) problem: string,
  ) {
    return this.guests.info(req.trialBrowser, problem);
  }

  @Post('session')
  @HttpCode(200)
  session(@Req() req: TrialRequest, @Res({ passthrough: true }) res: Response) {
    this.guests.ensureOpen();
    if (!req.trialBrowser) setGuestCookie(res, this.config);
    return { ready: true };
  }

  @Post()
  @HttpCode(202)
  create(
    @Req() req: TrialRequest,
    @Body({ schema: trialCreate }) body: TrialCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    if (!req.trialBrowser)
      fail('COOKIE', '브라우저 쿠키를 허용한 뒤 다시 시도해 주세요.', 403);
    return this.guests.create(req.trialBrowser, body, key);
  }

  @Get(':id')
  get(@Req() req: TrialRequest, @Param('id', { schema: idSchema }) id: string) {
    return this.service.get(req.trialOwner, id);
  }

  @Post(':id/tickets')
  @HttpCode(200)
  ticket(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.ticket(req.trialOwner, id);
  }

  @Post(':id/enter')
  @HttpCode(200)
  enter(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.enter(req.trialOwner, id);
  }

  @Post(':id/extend')
  @HttpCode(200)
  extend(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.extend(req.trialOwner, id);
  }

  @Post(':id/start')
  @HttpCode(200)
  start(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: workspaceStart }) body: WorkspaceStart,
  ) {
    return this.service.start(req.trialOwner, id, body);
  }

  @Post(':id/resume')
  @HttpCode(202)
  resume(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.resume(req.trialOwner, id);
  }

  @Post(':id/leave')
  @HttpCode(202)
  leave(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.leave(req.trialOwner, id);
  }

  @Post(':id/continue')
  @HttpCode(200)
  async keepWorking(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    const a = await this.store.owned(req.trialOwner, id);
    if (!isWorking(a))
      fail('NOT_RUNNING', '진행 중인 체험에서만 계속할 수 있습니다.');
    await this.store.activity(a);
    return this.service.get(req.trialOwner, id);
  }

  @Post(':id/delete')
  @HttpCode(200)
  async remove(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: workspaceConfirm }) _body: { confirm: true },
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.trialBrowser) fail('FORBIDDEN', '체험 쿠키가 필요합니다.', 403);
    if (await this.guests.revoke(req.trialBrowser, id))
      setGuestCookie(res, this.config, true);
    return { deleted: true };
  }

  @Post(':id/submit')
  @HttpCode(202)
  submit(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: workspaceSubmit }) body: WorkspaceSubmit,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.service.submit(req.trialOwner, id, body, key);
  }

  @Get(':id/submission')
  submission(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Query('path', { schema: workspacePath.optional() }) path?: string,
  ) {
    return this.service.submission(req.trialOwner, id, path);
  }

  @Get(':id/activity')
  activity(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Query('after', {
      schema: z.coerce.number().int().min(0).max(2147483647).optional(),
    })
    after?: number,
  ) {
    return this.analysis.activity(req.trialOwner, id, after ?? 0);
  }

  @Get(':id/analysis/replay')
  replay(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.analysis.replay(req.trialOwner, id);
  }

  @Post(':id/analysis/replay')
  @HttpCode(200)
  async replayNotes(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    const { notes } = await this.analysis.replay(req.trialOwner, id);
    return { notes };
  }

  @Get(':id/analysis/written')
  review(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.evaluation.written(req.trialOwner, id);
  }

  @Post(':id/analysis/written')
  @HttpCode(202)
  grade(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: writtenInput }) input: WrittenInput,
  ) {
    return this.evaluation.written(req.trialOwner, id, input);
  }

  @Post(':id/analysis/written/chat')
  @HttpCode(200)
  chat(
    @Req() req: TrialRequest,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: writtenQuestion }) input: WrittenQuestion,
  ) {
    return this.evaluation.chat(req.trialOwner, id, input);
  }
}
