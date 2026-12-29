import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Redirect,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type Stills,
  stillsSchema,
  type WatchAttempts,
  watchAttemptsSchema,
} from '@project-c/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import { LogAccess } from '../reviewer/access-log.js';
import { ReviewerGuard } from '../session-guards.js';
import { ProctoringService } from '../proctoring.service.js';
import { MonitorFeed } from './monitor-feed.service.js';
import { StillsService } from './stills.service.js';

const idSchema = z.uuid();
const inviteTokenSchema = z.string().max(200);

/** 로그인이 만료된 뒤에도 계속 보지 못하게 이만큼 지나면 끊는다. 현황판이 다시 연결하며 로그인을 확인한다. */
const MAX_STREAM_MS = 30 * 60 * 1000;

@ApiTags('시험 감독')
@Controller('proctoring')
export class MonitorController {
  constructor(
    private readonly feed: MonitorFeed,
    private readonly stills: StillsService,
    private readonly proctoring: ProctoringService,
  ) {}

  @Get('invites/:inviteToken/stills')
  @UseGuards(ReviewerGuard)
  @LogAccess('stills-listed')
  @ApiOperation({
    summary: '어느 순간의 정지 화면에 쓸 영상 조각과 얼굴 사진 (담당자용)',
  })
  @ApiOkResponse({ standardSchema: stillsSchema })
  findStills(
    @Param('inviteToken', { schema: inviteTokenSchema }) inviteToken: string,
    @Query('at', { schema: z.iso.datetime() }) at: string,
  ): Promise<Stills> {
    return this.stills.findStills(inviteToken, new Date(at));
  }

  // 파일은 재생할 때와 같다. 카드에 정지 화면만 보인 것과 재생한 것을 열람 기록에서 구별할 수 있게 주소를 나눈다.
  @Get('sessions/:sessionId/segments/:segmentId/still')
  @Redirect()
  @UseGuards(ReviewerGuard)
  @LogAccess('still-viewed')
  @ApiOperation({ summary: '정지 화면에 쓸 영상 조각 (담당자용)' })
  async still(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('segmentId', { schema: idSchema }) segmentId: string,
  ): Promise<{ url: string }> {
    return { url: await this.proctoring.createVideoUrl(sessionId, segmentId) };
  }

  // 초대 토큰이 많으면 주소에 다 넣을 수 없고, 주소는 서버 로그에 남으므로 본문으로 받는다.
  @Post('monitor/stream')
  @HttpCode(200)
  @UseGuards(ReviewerGuard)
  @LogAccess('status-watched')
  @ApiOperation({
    summary:
      '여러 응시자의 현황을 이어서 받기 (담당자용). SSE로 monitorMessageSchema를 보낸다',
  })
  @ApiOkResponse({ content: { 'text/event-stream': {} } })
  stream(
    @Body({ schema: watchAttemptsSchema }) { inviteTokens }: WatchAttempts,
    @Res() response: Response,
  ): void {
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      // no-transform이 없으면 Next.js가, x-accel-buffering이 없으면 Nginx가 모았다가 보낸다.
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    });
    response.flushHeaders();
    const stop = this.feed.watch({
      inviteTokens,
      send: (message) => {
        // 느린 담당자에게 쌓아 두면 서버의 메모리가 늘어난다.
        if (response.writableNeedDrain) {
          return false;
        }
        response.write(`data: ${JSON.stringify(message)}\n\n`);
        return true;
      },
      close: () => response.end(),
    });
    const timer = setTimeout(() => response.end(), MAX_STREAM_MS);
    response.on('close', () => {
      clearTimeout(timer);
      stop();
    });
  }
}
