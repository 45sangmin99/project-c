import {
  Body,
  Controller,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type WatchAttempts, watchAttemptsSchema } from '@project-c/contracts';
import type { Response } from 'express';
import { LogAccess } from '../reviewer/access-log.js';
import { ReviewerGuard } from '../session-guards.js';
import { MonitorFeed } from './monitor-feed.service.js';

/** 로그인이 만료된 뒤에도 계속 보지 못하게 이만큼 지나면 끊는다. 현황판이 다시 연결하며 로그인을 확인한다. */
const MAX_STREAM_MS = 30 * 60 * 1000;

@ApiTags('시험 감독')
@Controller('proctoring')
export class MonitorController {
  constructor(private readonly feed: MonitorFeed) {}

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
