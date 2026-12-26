import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Redirect,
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
  type CreateProctoringSession,
  createProctoringSessionSchema,
  type EndProctoringSession,
  endProctoringSessionSchema,
  type ProctoringRecord,
  proctoringRecordSchema,
  type ProctoringSession,
  proctoringSessionSchema,
  type ReserveSegment,
  reserveSegmentSchema,
  type SegmentUpload,
  segmentUploadSchema,
} from '@project-c/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import { ProctoringService, type SessionState } from './proctoring.service.js';
import {
  getAccessCookieName,
  getAccessCookieOptions,
} from './session-access.js';
import {
  RecordViewerGuard,
  ReviewerGuard,
  SessionOwnerGuard,
} from './session-guards.js';

const idSchema = z.uuid();
const inviteTokenSchema = z.string().max(200);

@ApiTags('시험 감독')
@Controller('proctoring')
export class ProctoringController {
  constructor(private readonly proctoring: ProctoringService) {}

  @Post('sessions')
  @ApiOperation({ summary: '감독 준비. 응시자의 쿠키를 함께 준다' })
  @ApiCreatedResponse({ standardSchema: proctoringSessionSchema })
  async create(
    @Body({ schema: createProctoringSessionSchema })
    input: CreateProctoringSession,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProctoringSession> {
    const { session, accessToken, expiresAt } =
      await this.proctoring.createSession(input);
    response.cookie(
      getAccessCookieName(session.id),
      accessToken,
      getAccessCookieOptions(expiresAt),
    );
    return toResponse(session);
  }

  @Get('sessions/:sessionId')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '감독 상태와 서버 시각' })
  @ApiOkResponse({ standardSchema: proctoringSessionSchema })
  async find(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringSession> {
    return toResponse(await this.proctoring.findSession(sessionId));
  }

  @Post('sessions/:sessionId/start')
  @HttpCode(200)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '녹화 시작' })
  @ApiOkResponse({ standardSchema: proctoringSessionSchema })
  async start(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringSession> {
    return toResponse(await this.proctoring.startSession(sessionId));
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
    @Body({ schema: reserveSegmentSchema }) segment: ReserveSegment,
  ): Promise<SegmentUpload> {
    return {
      uploadUrl: await this.proctoring.reserveSegment(sessionId, segment),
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
  ): Promise<void> {
    return this.proctoring.confirmSegment(sessionId, segmentId);
  }

  @Get('sessions/:sessionId/segments/:segmentId/video')
  @Redirect()
  @UseGuards(RecordViewerGuard)
  @ApiOperation({ summary: '영상 조각 재생' })
  async video(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('segmentId', { schema: idSchema }) segmentId: string,
  ): Promise<{ url: string }> {
    return { url: await this.proctoring.createVideoUrl(sessionId, segmentId) };
  }

  @Get('sessions/:sessionId/record')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '내 감독 기록' })
  @ApiOkResponse({ standardSchema: proctoringRecordSchema })
  findRecord(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringRecord> {
    return this.proctoring.findRecord(sessionId);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '내 연습 감독 기록 삭제' })
  @ApiNoContentResponse()
  delete(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<void> {
    return this.proctoring.deletePracticeSession(sessionId);
  }

  @Get('invites/:inviteToken/record')
  @UseGuards(ReviewerGuard)
  @ApiOperation({ summary: '지원자의 감독 기록 (담당자용)' })
  @ApiOkResponse({ standardSchema: proctoringRecordSchema })
  findRecordByInvite(
    @Param('inviteToken', { schema: inviteTokenSchema }) inviteToken: string,
  ): Promise<ProctoringRecord> {
    return this.proctoring.findRecordByInvite(inviteToken);
  }
}

function toResponse(session: SessionState): ProctoringSession {
  return {
    id: session.id,
    mode: session.mode,
    startedAt: session.startedAt?.toISOString() ?? null,
    endedAt: session.endedAt?.toISOString() ?? null,
    serverTime: new Date().toISOString(),
  };
}
