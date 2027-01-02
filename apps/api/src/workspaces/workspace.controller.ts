import { planningInput, planWithCodex } from './musinsa-codex.js';
import {
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpException,
  Param,
  Post,
  Query,
  Res,
  UseFilters,
  UseGuards,
  type ExceptionFilter,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  browserActions,
  type BrowserActions,
  browserAnswers,
  browserChatInput,
  type BrowserAnswers,
  type BrowserChatInput,
  assessmentGradeRequest,
  type AssessmentGradeRequest,
  writtenInput,
  writtenQuestion,
  type WrittenInput,
  type WrittenQuestion,
  coachingQuestion,
  type CoachingQuestion,
  workspaceConfirm,
  workspaceConsent,
  workspaceCreate,
  workspacePath,
  workspaceProblem,
  workspaceStart,
  workspaceSubmit,
  type WorkspaceConsent,
  type WorkspaceCreate,
  type WorkspaceStart,
  type WorkspaceSubmit,
} from '@project-c/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { WorkspaceService } from './workspace.service.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import { WorkspaceStore } from './workspace-store.js';
import { readWorkspaceAssessment } from './workspace-assessment.js';
import { gradeSubmission } from './assessment-grade.js';
import { readBrowserAnswers, saveBrowserAnswers } from './browser-answers.js';
import { askBrowserAgent, readBrowserAssistant } from './browser-chat.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceEvents } from './workspace-events.js';

const idSchema = z.uuid();
const output = z.object({
  retryId: z.uuid().optional(),
  code: z.string(),
  message: z.string(),
  retryable: z.boolean(),
});
@Catch()
export class WorkspaceErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const body = output.safeParse(
      error instanceof HttpException ? error.getResponse() : null,
    );
    response.status(status).send(
      body.success
        ? body.data
        : status === 401
          ? {
              code: 'LOGIN',
              message: '다시 로그인해 주세요.',
              retryable: false,
            }
          : status < 500
            ? {
                code: 'INPUT',
                message: '요청 내용을 확인해 주세요.',
                retryable: false,
              }
            : {
                code: 'UNAVAILABLE',
                message: '작업 환경에 연결하지 못했습니다. 다시 시도해 주세요.',
                retryable: true,
              },
    );
  }
}

@ApiTags('개인 연습')
@Controller('v1/attempts')
@UseGuards(UserGuard)
@UseFilters(WorkspaceErrors)
export class WorkspaceController {
  constructor(
    private readonly service: WorkspaceService,
    private readonly analysis: WorkspaceAnalysisService,
    private readonly store: WorkspaceStore,
    private readonly storage: WorkspaceStorage,
    private readonly events: WorkspaceEvents,
  ) {}
  @Get('coding-models')
  @Header('Cache-Control', 'private, no-store')
  codingModels() {
    return this.service.codingModels();
  }
  @Get('best-ranks')
  @Header('Cache-Control', 'private, no-store')
  bestRanks(@User() u: CurrentUser) {
    return this.analysis.bestRanks(u.id);
  }

  @Get('consent')
  consent(@User() u: CurrentUser) {
    return this.service.consent(u.id);
  }

  @Post('consent')
  @HttpCode(200)
  agree(
    @User() u: CurrentUser,
    @Body({ schema: workspaceConsent }) body: WorkspaceConsent,
  ) {
    return this.service.agree(u.id, body);
  }

  @Post('consent/withdraw')
  @HttpCode(200)
  revoke(
    @User() u: CurrentUser,
    @Body({ schema: workspaceConfirm }) _body: { confirm: true },
  ) {
    return this.service.withdraw(u.id);
  }

  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  history(@User() u: CurrentUser) {
    return this.service.history(u.id);
  }

  @Get('latest/:problem')
  async latest(
    @User() u: CurrentUser,
    @Param('problem', { schema: workspaceProblem }) problem: string,
    @Query('state', { schema: z.literal('SUBMITTED').optional() })
    state?: 'SUBMITTED',
  ) {
    return { attempt: await this.service.latest(u.id, problem, state) };
  }

  @Post()
  @HttpCode(202)
  create(
    @User() u: CurrentUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body({ schema: workspaceCreate }) body: WorkspaceCreate,
  ) {
    return this.service.create(u.id, body, key);
  }

  @Get(':id')
  get(@User() u: CurrentUser, @Param('id', { schema: idSchema }) id: string) {
    return this.service.get(u.id, id);
  }

  @Post(':id/codex/plan')
  @HttpCode(200)
  plan(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: planningInput }) body: z.infer<typeof planningInput>,
  ) {
    return planWithCodex(this.store, u.id, id, body);
  }

  @Get(':id/assessment')
  @Header('Cache-Control', 'private, no-store')
  assessment(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return readWorkspaceAssessment(this.store, u.id, id);
  }

  @Post(':id/assessment-grade')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  gradeAssessment(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: assessmentGradeRequest }) body: AssessmentGradeRequest,
  ) {
    return gradeSubmission(
      this.store,
      this.storage,
      this.events,
      u.id,
      id,
      body,
    );
  }

  @Get(':id/answers')
  answers(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return readBrowserAnswers(this.store, this.storage, u.id, id);
  }

  @Post(':id/answers')
  @HttpCode(200)
  saveAnswers(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: browserAnswers }) body: BrowserAnswers,
  ) {
    return saveBrowserAnswers(
      this.store,
      this.storage,
      u.id,
      id,
      body,
      this.events,
    );
  }

  @Post(':id/actions')
  @HttpCode(200)
  actions(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: browserActions }) body: BrowserActions,
  ) {
    return this.events.recordActions(u.id, id, body);
  }

  @Get(':id/activity')
  @Header('Cache-Control', 'private, no-store')
  activity(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Query('after', {
      schema: z.coerce.number().int().min(0).max(2147483647).optional(),
    })
    after?: number,
  ) {
    return this.analysis.activity(u.id, id, after ?? 0);
  }

  @Get(':id/agent')
  @Header('Cache-Control', 'private, no-store')
  assistant(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return readBrowserAssistant(this.store, u.id, id, this.events);
  }

  @Post(':id/agent')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(200)
  async agent(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: browserChatInput }) body: BrowserChatInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const abort = new AbortController();
    const cancel = () => abort.abort();
    res.once('close', cancel);
    try {
      return await askBrowserAgent(
        this.store,
        u.id,
        id,
        body,
        this.events,
        abort.signal,
      );
    } finally {
      res.off('close', cancel);
    }
  }

  @Post(':id/tickets')
  @HttpCode(200)
  ticket(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.ticket(u.id, id);
  }

  @Post(':id/enter')
  @HttpCode(200)
  enter(@User() u: CurrentUser, @Param('id', { schema: idSchema }) id: string) {
    return this.service.enter(u.id, id);
  }

  @Post(':id/release')
  @HttpCode(200)
  release(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.release(u.id, id);
  }

  @Post(':id/extend')
  @HttpCode(200)
  extend(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.service.extend(u.id, id);
  }

  @Post(':id/start')
  @HttpCode(200)
  start(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: workspaceStart }) body: WorkspaceStart,
  ) {
    return this.service.start(u.id, id, body);
  }

  @Post(':id/resume')
  async resume(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.service.resume(u.id, id);
    response.status(
      result.state === 'PREPARING' || result.state === 'RECOVERING' ? 202 : 200,
    );
    return result;
  }

  @Post(':id/leave')
  @HttpCode(202)
  leave(@User() u: CurrentUser, @Param('id', { schema: idSchema }) id: string) {
    return this.service.leave(u.id, id);
  }

  @Post(':id/abandon')
  @HttpCode(202)
  abandon(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: workspaceConfirm }) _body: { confirm: true },
  ) {
    return this.service.abandon(u.id, id);
  }

  @Post(':id/submit')
  @HttpCode(202)
  submit(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body({ schema: workspaceSubmit }) body: WorkspaceSubmit,
  ) {
    return this.service.submit(u.id, id, body, key);
  }

  @Get(':id/analysis/replay')
  @Header('Cache-Control', 'private, no-store')
  replay(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.analysis.replay(u.id, id);
  }
  @Post(':id/analysis/replay/turns')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  replayTurns(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.analysis.replayTurns(u.id, id);
  }
  @Post(':id/analysis/replay')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async replayNotes(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: z.strictObject({}) }) _body: Record<string, never>,
  ) {
    const { notes } = await this.analysis.replay(u.id, id, true);
    return { notes };
  }
  @Get(':id/analysis/written')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  review(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.analysis.written(u.id, id);
  }

  @Post(':id/analysis/written')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  gradeWritten(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: writtenInput }) input: WrittenInput,
  ) {
    return this.analysis.written(u.id, id, input);
  }

  @Post(':id/analysis/written/chat')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  discussWritten(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: writtenQuestion }) input: WrittenQuestion,
  ) {
    return this.analysis.writtenChat(u.id, id, input);
  }

  @Get(':id/analysis')
  @Header('Cache-Control', 'private, no-store')
  getAnalysis(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.analysis.read(u.id, id, false);
  }

  @Post(':id/analysis/chat')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  askCoach(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: coachingQuestion }) input: CoachingQuestion,
  ) {
    return this.analysis.ask(u.id, id, input);
  }

  @Post(':id/analysis')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  feedback(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: z.strictObject({}) }) _body: Record<string, never>,
  ) {
    return this.analysis.read(u.id, id, true);
  }

  @Get(':id/submission')
  @Header('Cache-Control', 'private, no-store')
  submission(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Query('path', { schema: workspacePath.optional() }) path?: string,
  ) {
    return this.service.submission(u.id, id, path);
  }
}
