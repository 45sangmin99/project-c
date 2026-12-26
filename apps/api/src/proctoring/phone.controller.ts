import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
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
  type ConnectPhone,
  connectPhoneSchema,
  type PhoneConnection,
  phoneConnectionSchema,
  type PhoneHeartbeat,
  phoneHeartbeatSchema,
  type PhonePairing,
  phonePairingSchema,
  type PhoneSession,
  phoneSessionSchema,
  type ProctoringSession,
  proctoringSessionSchema,
  type ReservePhoneSegment,
  reservePhoneSegmentSchema,
  type SegmentUpload,
  segmentUploadSchema,
} from '@project-c/contracts';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { PhoneService } from './phone.service.js';
import { ProctoringService } from './proctoring.service.js';
import {
  accessCookieOptions,
  getPhoneCookieName,
  readPhoneToken,
} from './session-access.js';
import {
  ConnectedPhoneGuard,
  PhoneUploaderGuard,
  SessionOwnerGuard,
} from './session-guards.js';
import { toSessionResponse } from './session-state.js';

const idSchema = z.uuid();

@ApiTags('시험 감독 휴대폰')
@Controller('proctoring')
export class PhoneController {
  constructor(
    private readonly phone: PhoneService,
    private readonly proctoring: ProctoringService,
  ) {}

  @Post('sessions/:sessionId/phone/pairing')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: 'QR 코드에 넣을 일회용 토큰' })
  @ApiCreatedResponse({ standardSchema: phonePairingSchema })
  createPairing(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<PhonePairing> {
    return this.phone.createPairing(sessionId);
  }

  @Get('sessions/:sessionId/phone')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '휴대폰이 촬영하고 있는지' })
  @ApiOkResponse({ standardSchema: phoneConnectionSchema })
  async findStatus(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<PhoneConnection> {
    return { status: await this.phone.findStatus(sessionId) };
  }

  @Delete('sessions/:sessionId/phone')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '시작하기 전에 휴대폰 연결 끊기' })
  @ApiNoContentResponse()
  disconnect(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<void> {
    return this.phone.disconnect(sessionId);
  }

  @Post('phone/connect')
  @HttpCode(200)
  @ApiOperation({ summary: '휴대폰 연결. 휴대폰의 쿠키를 함께 준다' })
  @ApiOkResponse({ standardSchema: proctoringSessionSchema })
  async connect(
    @Body({ schema: connectPhoneSchema }) { token }: ConnectPhone,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProctoringSession> {
    const { session, accessToken } = await this.phone.connect(token);
    response.cookie(
      getPhoneCookieName(session.id),
      accessToken,
      accessCookieOptions,
    );
    return toSessionResponse(session);
  }

  @Post('sessions/:sessionId/phone/heartbeat')
  @HttpCode(200)
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({
    summary: '휴대폰의 상태를 알리고 감독 상태를 받는다 (휴대폰용)',
  })
  @ApiOkResponse({ standardSchema: phoneSessionSchema })
  async recordHeartbeat(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: phoneHeartbeatSchema }) { isActive }: PhoneHeartbeat,
    @Req() request: Request,
  ): Promise<PhoneSession> {
    const session = await this.phone.recordHeartbeat(
      sessionId,
      readPhoneToken(request, sessionId) ?? '',
      isActive,
    );
    return {
      ...toSessionResponse(session),
      placementShotId: session.placementShotId,
    };
  }

  @Post('sessions/:sessionId/phone/placement-shot')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '세워 둔 휴대폰으로 배치 사진 찍기 (컴퓨터용)' })
  @ApiNoContentResponse()
  requestPlacementShot(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<void> {
    return this.phone.requestPlacementShot(sessionId);
  }

  @Post('sessions/:sessionId/phone/segments')
  @HttpCode(200)
  @UseGuards(PhoneUploaderGuard)
  @ApiOperation({ summary: '휴대폰 영상 조각을 올릴 주소. 다시 불러도 된다' })
  @ApiOkResponse({ standardSchema: segmentUploadSchema })
  async reserveSegment(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: reservePhoneSegmentSchema }) segment: ReservePhoneSegment,
    @Req() request: Request,
  ): Promise<SegmentUpload> {
    await this.phone.checkCanUpload(
      sessionId,
      readPhoneToken(request, sessionId),
      new Date(segment.startedAt),
    );
    return {
      uploadUrl: await this.proctoring.reserveSegment(sessionId, segment),
    };
  }

  @Post('sessions/:sessionId/phone/segments/:segmentId/confirm')
  @HttpCode(204)
  @UseGuards(PhoneUploaderGuard)
  @ApiOperation({ summary: '올린 휴대폰 영상 조각 확인' })
  @ApiNoContentResponse()
  confirmSegment(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('segmentId', { schema: idSchema }) segmentId: string,
    @Req() request: Request,
  ): Promise<void> {
    return this.proctoring.confirmSegment(sessionId, segmentId, {
      device: 'phone',
      accessToken: readPhoneToken(request, sessionId),
    });
  }
}
