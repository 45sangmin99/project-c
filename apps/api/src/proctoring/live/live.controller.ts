import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AnswerLive,
  answerLiveSchema,
  LIVE_ALIVE_MS,
  type LiveDevice,
  type LiveMessage,
  type WatchLive,
  watchLiveSchema,
  type WatchRoute,
  watchRouteSchema,
} from '@project-c/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import type { CurrentUser } from '../../identity/access-token.js';
import { User, UserGuard } from '../../identity/user.guard.js';
import { LogAccess } from '../reviewer/access-log.js';
import { ReviewerAccess } from '../reviewer/reviewer-access.js';
import {
  ConnectedPhoneGuard,
  ReviewerGuard,
  SessionOwnerGuard,
} from '../session-guards.js';
import { LiveRequests } from './live-requests.service.js';

const idSchema = z.uuid();
/** 로그인이 만료된 뒤에도 계속 보지 못하게 이만큼 지나면 끊는다. 화면이 다시 연결하며 로그인을 확인한다. */
const MAX_WATCH_MS = 30 * 60 * 1000;

@ApiTags('시험 감독 실시간 보기')
@Controller('proctoring/sessions/:sessionId')
export class LiveController {
  constructor(
    private readonly live: LiveRequests,
    private readonly reviewers: ReviewerAccess,
  ) {}

  // 영상이 나가지 않으므로 열람 기록은 남기지 않는다. TURN 서버의 비밀번호가 들어 있어 담당자에게만 준다.
  @Get('live/route')
  @UseGuards(UserGuard)
  @ApiOperation({ summary: '실시간 연결에 쓸 STUN과 TURN 서버 (담당자용)' })
  @ApiOkResponse({ standardSchema: watchRouteSchema })
  async findRoute(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @User() user: CurrentUser,
  ): Promise<WatchRoute> {
    if (!(await this.reviewers.canReviewSession(user.id, sessionId))) {
      throw new NotFoundException();
    }
    return {
      ...this.live.createRoute(),
      serverTime: new Date().toISOString(),
    };
  }

  // 녹화한 영상을 재생한 것과 같은 이름으로 남긴다. 조각의 ID가 없는 것이 실시간으로 본 것이다.
  @Post('live/watch')
  @HttpCode(200)
  @UseGuards(ReviewerGuard)
  @LogAccess('video-played')
  @ApiOperation({
    summary:
      '응시자의 기기에 실시간 영상을 요청하고 답을 이어서 받기 (담당자용). SSE로 liveMessageSchema를 보낸다. 연결을 끊으면 기기도 멈춘다. 다른 화면에서 보고 있으면 409',
  })
  @ApiOkResponse({ content: { 'text/event-stream': {} } })
  watch(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: watchLiveSchema }) { device, offer }: WatchLive,
    @Res() response: Response,
  ): void {
    const send = (message: LiveMessage) =>
      response.write(`data: ${JSON.stringify(message)}\n\n`);
    const close = this.live.open({
      sessionId,
      device,
      offer,
      onAnswer: (answer) => send({ type: 'answer', answer }),
    });
    if (!close) {
      throw new ConflictException('다른 화면에서 실시간으로 보고 있습니다.');
    }
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      // no-transform이 없으면 Next.js가, x-accel-buffering이 없으면 Nginx가 모았다가 보낸다.
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    });
    send({ type: 'alive' });
    const aliveTimer = setInterval(() => {
      // 화면이 사라졌는데 연결만 남아 있으면 응시자가 계속 보내지 않게 끊는다.
      if (response.writableNeedDrain) {
        response.destroy();
      } else {
        send({ type: 'alive' });
      }
    }, LIVE_ALIVE_MS);
    const endTimer = setTimeout(() => response.end(), MAX_WATCH_MS);
    response.on('close', () => {
      clearInterval(aliveTimer);
      clearTimeout(endTimer);
      close();
    });
  }

  @Post('live/:liveId/answer')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '실시간 보기 요청에 답하기 (컴퓨터용)' })
  @ApiNoContentResponse()
  answerFromComputer(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('liveId', { schema: idSchema }) id: string,
    @Body({ schema: answerLiveSchema }) { answer }: AnswerLive,
  ): void {
    this.answer(sessionId, 'computer', { id, answer });
  }

  @Post('phone/live/:liveId/answer')
  @HttpCode(204)
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({ summary: '실시간 보기 요청에 답하기 (휴대폰용)' })
  @ApiNoContentResponse()
  answerFromPhone(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('liveId', { schema: idSchema }) id: string,
    @Body({ schema: answerLiveSchema }) { answer }: AnswerLive,
  ): void {
    this.answer(sessionId, 'phone', { id, answer });
  }

  private answer(
    sessionId: string,
    device: LiveDevice,
    answered: { readonly id: string; readonly answer: string },
  ): void {
    if (!this.live.answer(sessionId, device, answered)) {
      throw new NotFoundException('담당자가 더 보고 있지 않습니다.');
    }
  }
}
