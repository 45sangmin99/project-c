import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Redirect,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type ComputerConnection,
  computerConnectionSchema,
  type ComputerHeartbeat,
  computerHeartbeatSchema,
  type CreateProctoringSession,
  createProctoringSessionSchema,
  type EndProctoringSession,
  endProctoringSessionSchema,
  type ProctoringRecord,
  proctoringRecordSchema,
  type ProctoringSession,
  proctoringSessionSchema,
  type ReserveComputerSegment,
  reserveComputerSegmentSchema,
  type SegmentUpload,
  segmentUploadSchema,
} from '@project-c/contracts';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { FileRetentionService } from './file-retention.service.js';
import { LiveRequests } from './live/live-requests.service.js';
import { ProctoringService } from './proctoring.service.js';
import {
  accessCookieOptions,
  getAccessCookieName,
  readAccessToken,
} from './session-access.js';
import { LogAccess } from './reviewer/access-log.js';
import {
  RecordViewerGuard,
  ReviewerGuard,
  SessionOwnerGuard,
  SessionUserGuard,
} from './session-guards.js';
import { toSessionResponse } from './session-state.js';
import { StatusService } from './status/status.service.js';

const idSchema = z.uuid();
const inviteTokenSchema = z.string().max(200);

@ApiTags('시험 감독')
@Controller('proctoring')
export class ProctoringController {
  constructor(
    private readonly proctoring: ProctoringService,
    private readonly files: FileRetentionService,
    private readonly status: StatusService,
    private readonly live: LiveRequests,
  ) {}

  @Post('sessions')
  @UseGuards(UserGuard)
  @ApiOperation({
    summary:
      '감독 준비. 응시자의 쿠키를 함께 준다. 내 계정에 묶이지 않은 초대면 403, 응시할 수 없으면 409',
  })
  @ApiCreatedResponse({ standardSchema: proctoringSessionSchema })
  async create(
    @Body({ schema: createProctoringSessionSchema })
    input: CreateProctoringSession,
    @User() user: CurrentUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProctoringSession> {
    const { session, accessToken } = await this.proctoring.createSession(
      input,
      user.id,
    );
    response.cookie(
      getAccessCookieName(session.id),
      accessToken,
      accessCookieOptions,
    );
    return toSessionResponse(session);
  }

  @Get('sessions/:sessionId')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '감독 상태와 서버 시각' })
  @ApiOkResponse({ standardSchema: proctoringSessionSchema })
  async find(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringSession> {
    return toSessionResponse(await this.proctoring.findSession(sessionId));
  }

  @Post('sessions/:sessionId/start')
  @HttpCode(200)
  @UseGuards(SessionOwnerGuard, SessionUserGuard)
  @ApiOperation({ summary: '녹화 시작' })
  @ApiOkResponse({ standardSchema: proctoringSessionSchema })
  async start(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringSession> {
    return toSessionResponse(await this.proctoring.startSession(sessionId));
  }

  @Post('sessions/:sessionId/heartbeat')
  @HttpCode(200)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({
    summary:
      '시험 중인 컴퓨터의 상태를 알리고 휴대폰의 상태와 실시간 보기 요청을 받는다',
  })
  @ApiOkResponse({ standardSchema: computerConnectionSchema })
  async recordHeartbeat(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: computerHeartbeatSchema }) heartbeat: ComputerHeartbeat,
  ): Promise<ComputerConnection> {
    return {
      status: await this.status.recordHeartbeat(sessionId, heartbeat),
      live: this.live.find(sessionId, 'computer'),
    };
  }

  @Post('sessions/:sessionId/end')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '녹화 끝' })
  @ApiNoContentResponse()
  end(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: endProctoringSessionSchema })
    { endedAt }: EndProctoringSession,
  ): Promise<void> {
    return this.proctoring.endSession(sessionId, new Date(endedAt));
  }

  @Post('sessions/:sessionId/segments')
  @HttpCode(200)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '영상 조각을 올릴 주소. 다시 불러도 된다' })
  @ApiOkResponse({ standardSchema: segmentUploadSchema })
  async reserveSegment(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: reserveComputerSegmentSchema })
    segment: ReserveComputerSegment,
  ): Promise<SegmentUpload> {
    return {
      uploadUrl: await this.proctoring.reserveSegment(
        sessionId,
        segment,
        segment,
      ),
    };
  }

  @Post('sessions/:sessionId/segments/:segmentId/confirm')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '올린 영상 조각 확인' })
  @ApiNoContentResponse()
  confirmSegment(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('segmentId', { schema: idSchema }) segmentId: string,
    @Req() request: Request,
  ): Promise<void> {
    return this.proctoring.confirmSegment(sessionId, segmentId, {
      device: 'computer',
      accessToken: readAccessToken(request, sessionId),
    });
  }

  @Get('sessions/:sessionId/segments/:segmentId/video')
  @Redirect()
  @UseGuards(RecordViewerGuard)
  @LogAccess('video-played')
  @ApiOperation({ summary: '영상 조각 재생' })
  async video(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('segmentId', { schema: idSchema }) segmentId: string,
  ): Promise<{ url: string }> {
    return { url: await this.proctoring.createVideoUrl(sessionId, segmentId) };
  }

  @Get('sessions/:sessionId/record')
  @UseGuards(SessionUserGuard)
  @ApiOperation({ summary: '내 감독 기록' })
  @ApiOkResponse({ standardSchema: proctoringRecordSchema })
  findRecord(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringRecord> {
    return this.proctoring.findRecord(sessionId);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(204)
  @UseGuards(SessionUserGuard)
  @ApiOperation({ summary: '내 연습 감독 삭제. 휴대폰의 연결도 끝난다' })
  @ApiNoContentResponse()
  delete(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<void> {
    return this.proctoring.deletePracticeSession(sessionId);
  }

  @Delete('sessions/:sessionId/preparation')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '시작하지 않은 감독 취소' })
  @ApiNoContentResponse()
  cancelPreparation(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<void> {
    return this.proctoring.cancelPreparation(sessionId);
  }

  @Post('sessions/:sessionId/complete-review')
  @HttpCode(204)
  @UseGuards(ReviewerGuard)
  @LogAccess('review-completed')
  @ApiOperation({
    summary:
      '검토를 완료하고, 같은 초대로 먼저 시작한 응시까지 영상과 사진을 바로 폐기. 장면과 판단은 남는다. 응시 중이면 409 (담당자용)',
  })
  @ApiNoContentResponse()
  completeReview(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<void> {
    return this.files.completeReview(sessionId);
  }

  @Get('invites/:inviteToken/record')
  @UseGuards(ReviewerGuard)
  @LogAccess('record-viewed')
  @ApiOperation({ summary: '지원자의 감독 기록 (담당자용)' })
  @ApiOkResponse({ standardSchema: proctoringRecordSchema })
  findRecordByInvite(
    @Param('inviteToken', { schema: inviteTokenSchema }) inviteToken: string,
  ): Promise<ProctoringRecord> {
    return this.proctoring.findRecordByInvite(inviteToken);
  }
}
