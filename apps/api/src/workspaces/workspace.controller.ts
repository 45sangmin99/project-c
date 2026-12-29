import {
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  Get,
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

const idSchema = z.uuid();
const output = z.object({
  code: z.string(),
  message: z.string(),
  retryable: z.boolean(),
});
@Catch()
class WorkspaceErrors implements ExceptionFilter {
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
  constructor(private readonly service: WorkspaceService) {}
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

  @Get('latest/:problem')
  async latest(
    @User() u: CurrentUser,
    @Param('problem', { schema: workspaceProblem }) problem: string,
  ) {
    return { attempt: await this.service.latest(u.id, problem) };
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

  @Get(':id/submission')
  submission(
    @User() u: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Query('path', { schema: workspacePath.optional() }) path?: string,
  ) {
    return this.service.submission(u.id, id, path);
  }
}
