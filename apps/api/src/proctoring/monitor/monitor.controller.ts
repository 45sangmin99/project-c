import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type FindMonitoredAttempts,
  findMonitoredAttemptsSchema,
  type MonitoredAttempts,
  monitoredAttemptsSchema,
} from '@project-c/contracts';
import { ReviewerGuard } from '../session-guards.js';
import { MonitorService } from './monitor.service.js';

@ApiTags('시험 감독')
@Controller('proctoring')
export class MonitorController {
  constructor(private readonly monitor: MonitorService) {}

  // 초대 토큰이 많으면 주소에 다 넣을 수 없고, 주소는 서버 로그에 남으므로 본문으로 받는다.
  @Post('monitor')
  @HttpCode(200)
  @UseGuards(ReviewerGuard)
  @ApiOperation({
    summary: '여러 응시자의 현황. 아무것도 바꾸지 않는다 (담당자용)',
  })
  @ApiOkResponse({ standardSchema: monitoredAttemptsSchema })
  async find(
    @Body({ schema: findMonitoredAttemptsSchema })
    { inviteTokens }: FindMonitoredAttempts,
  ): Promise<MonitoredAttempts> {
    return {
      attempts: await this.monitor.findAttempts(inviteTokens),
      serverTime: new Date().toISOString(),
    };
  }
}
