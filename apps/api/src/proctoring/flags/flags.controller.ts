import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type FaceFlags,
  faceFlagsSchema,
  type FalsePositiveRates,
  falsePositiveRatesSchema,
  type ProctoringEvent,
  proctoringEventSchema,
  type SetFlagVerdict,
  setFlagVerdictSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import { ReviewerGuard, SessionOwnerGuard } from '../session-guards.js';
import { FlagsService } from './flags.service.js';

const idSchema = z.uuid();
const flagKeySchema = z.string().max(200);

@ApiTags('시험 감독')
@Controller('proctoring')
export class FlagsController {
  constructor(private readonly flags: FlagsService) {}

  @Post('sessions/:sessionId/events')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '창 이탈과 모니터 추가. 다시 불러도 된다' })
  @ApiNoContentResponse()
  saveEvent(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: proctoringEventSchema }) event: ProctoringEvent,
  ): Promise<void> {
    return this.flags.saveEvent(sessionId, event);
  }

  @Get('sessions/:sessionId/face-flags')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '응시자에게 알릴, 웹캠에서 찾은 장면' })
  @ApiOkResponse({ standardSchema: faceFlagsSchema })
  async findFaceFlags(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<FaceFlags> {
    return { flags: await this.flags.findFaceFlags(sessionId) };
  }

  @Put('sessions/:sessionId/flags/:flagKey/verdict')
  @HttpCode(204)
  @UseGuards(ReviewerGuard)
  @ApiOperation({
    summary:
      '의심 장면에 대한 판단. 영상을 폐기하기 전까지 바꿀 수 있다 (담당자용)',
  })
  @ApiNoContentResponse()
  setVerdict(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('flagKey', { schema: flagKeySchema }) flagKey: string,
    @Body({ schema: setFlagVerdictSchema }) { verdict }: SetFlagVerdict,
  ): Promise<void> {
    return this.flags.setVerdict(sessionId, flagKey, verdict);
  }

  @Get('flags/false-positive-rates')
  @UseGuards(ReviewerGuard)
  @ApiOperation({
    summary: '판단한 장면 중 “문제 없음”의 비율. 종류별 (담당자용)',
  })
  @ApiOkResponse({ standardSchema: falsePositiveRatesSchema })
  async findFalsePositiveRates(): Promise<FalsePositiveRates> {
    return { rates: await this.flags.findFalsePositiveRates() };
  }
}
