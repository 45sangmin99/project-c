import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Redirect,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AcceptPhoto,
  acceptPhotoSchema,
  type DeskChecklist,
  deskChecklistSchema,
  type PhoneFacePhotos,
  phoneFacePhotosSchema,
  type PhotoUpload,
  photoUploadSchema,
  type ProctoringPhotos,
  proctoringPhotosSchema,
  type ReserveComputerPhoto,
  reserveComputerPhotoSchema,
  type ReservePhonePhoto,
  reservePhonePhotoSchema,
} from '@project-c/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import { readAccessToken, readPhoneToken } from '../session-access.js';
import {
  ConnectedPhoneGuard,
  RecordViewerGuard,
  ReviewerGuard,
  SessionOwnerGuard,
} from '../session-guards.js';
import { PhotosService } from './photos.service.js';

const idSchema = z.uuid();
const inviteTokenSchema = z.string().max(200);

@ApiTags('시험 감독 사진')
@Controller('proctoring')
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Get('sessions/:sessionId/photos')
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '올린 사진의 목록' })
  @ApiOkResponse({ standardSchema: proctoringPhotosSchema })
  find(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringPhotos> {
    return this.photos.findPhotos(sessionId);
  }

  @Post('sessions/:sessionId/photos')
  @HttpCode(200)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '컴퓨터에서 찍은 사진을 올릴 주소' })
  @ApiOkResponse({ standardSchema: photoUploadSchema })
  async reserve(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: reserveComputerPhotoSchema }) photo: ReserveComputerPhoto,
  ): Promise<PhotoUpload> {
    return { uploadUrl: await this.photos.reservePhoto(sessionId, photo) };
  }

  @Post('sessions/:sessionId/photos/:photoId/confirm')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({ summary: '컴퓨터에서 올린 사진 확인' })
  @ApiNoContentResponse()
  confirm(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('photoId', { schema: idSchema }) photoId: string,
    @Req() request: Request,
  ): Promise<void> {
    return this.photos.confirmPhoto(sessionId, photoId, {
      device: 'computer',
      accessToken: readAccessToken(request, sessionId),
    });
  }

  @Post('sessions/:sessionId/photos/:photoId/accept')
  @HttpCode(204)
  @UseGuards(SessionOwnerGuard)
  @ApiOperation({
    summary: '컴퓨터에서 배치 사진을 확인하고 넘어가기',
  })
  @ApiNoContentResponse()
  accept(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('photoId', { schema: idSchema }) photoId: string,
    @Body({ schema: acceptPhotoSchema }) { dismissedIndexes }: AcceptPhoto,
    @Req() request: Request,
  ): Promise<void> {
    return this.photos.acceptPhoto(sessionId, photoId, dismissedIndexes, {
      device: 'computer',
      accessToken: readAccessToken(request, sessionId),
    });
  }

  @Get('sessions/:sessionId/photos/:photoId/image')
  @Redirect()
  @UseGuards(RecordViewerGuard)
  @ApiOperation({ summary: '사진 보기' })
  async image(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('photoId', { schema: idSchema }) photoId: string,
  ): Promise<{ url: string }> {
    return { url: await this.photos.createImageUrl(sessionId, photoId) };
  }

  @Get('sessions/:sessionId/phone/photos')
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({
    summary: '올린 사진의 목록 (휴대폰용). 얼굴 사진 말고는 볼 수 없다',
  })
  @ApiOkResponse({ standardSchema: proctoringPhotosSchema })
  findForPhone(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<ProctoringPhotos> {
    return this.photos.findPhotos(sessionId);
  }

  @Post('sessions/:sessionId/phone/photos')
  @HttpCode(200)
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({ summary: '휴대폰에서 찍고 확인한 사진을 올릴 주소' })
  @ApiOkResponse({ standardSchema: photoUploadSchema })
  async reserveFromPhone(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: reservePhonePhotoSchema }) photo: ReservePhonePhoto,
  ): Promise<PhotoUpload> {
    return {
      uploadUrl: await this.photos.reservePhoto(sessionId, photo, photo),
    };
  }

  @Get('sessions/:sessionId/phone/face-photos')
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({ summary: '휴대폰이 신분증과 비교할 얼굴 사진' })
  @ApiOkResponse({ standardSchema: phoneFacePhotosSchema })
  findFacesForPhone(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
  ): Promise<PhoneFacePhotos> {
    return this.photos.findFacePhotos(sessionId);
  }

  @Post('sessions/:sessionId/phone/photos/:photoId/confirm')
  @HttpCode(204)
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({ summary: '휴대폰에서 올린 사진 확인' })
  @ApiNoContentResponse()
  confirmFromPhone(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('photoId', { schema: idSchema }) photoId: string,
    @Req() request: Request,
  ): Promise<void> {
    return this.photos.confirmPhoto(sessionId, photoId, {
      device: 'phone',
      accessToken: readPhoneToken(request, sessionId),
    });
  }

  @Post('sessions/:sessionId/phone/photos/:photoId/accept')
  @HttpCode(204)
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({
    summary:
      '휴대폰에서 책상이나 배치 사진을 확인하고 넘어가기. 답하지 않은 물건이 있으면 409',
  })
  @ApiNoContentResponse()
  acceptFromPhone(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Param('photoId', { schema: idSchema }) photoId: string,
    @Body({ schema: acceptPhotoSchema }) { dismissedIndexes }: AcceptPhoto,
    @Req() request: Request,
  ): Promise<void> {
    return this.photos.acceptPhoto(sessionId, photoId, dismissedIndexes, {
      device: 'phone',
      accessToken: readPhoneToken(request, sessionId),
    });
  }

  @Put('sessions/:sessionId/phone/desk-checklist')
  @HttpCode(204)
  @UseGuards(ConnectedPhoneGuard)
  @ApiOperation({ summary: '책상에서 치웠다고 확인한 물건 (휴대폰용)' })
  @ApiNoContentResponse()
  saveChecklist(
    @Param('sessionId', { schema: idSchema }) sessionId: string,
    @Body({ schema: deskChecklistSchema }) { clearedItems }: DeskChecklist,
    @Req() request: Request,
  ): Promise<void> {
    return this.photos.saveChecklist(
      sessionId,
      clearedItems,
      readPhoneToken(request, sessionId),
    );
  }

  @Get('invites/:inviteToken/photos')
  @UseGuards(ReviewerGuard)
  @ApiOperation({ summary: '지원자가 시작하기 전에 찍은 사진 (담당자용)' })
  @ApiOkResponse({ standardSchema: proctoringPhotosSchema })
  findByInvite(
    @Param('inviteToken', { schema: inviteTokenSchema }) inviteToken: string,
  ): Promise<ProctoringPhotos> {
    return this.photos.findPhotosByInvite(inviteToken);
  }
}
