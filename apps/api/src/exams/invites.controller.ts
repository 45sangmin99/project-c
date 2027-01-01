import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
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
  type ClaimInvite,
  claimInviteSchema,
  type ExamInvite,
  examInviteSchema,
} from '@project-c/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import {
  AccessTokenVerifier,
  type CurrentUser,
} from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { InvitesService } from './invites.service.js';

const tokenSchema = z.string().max(200);

@ApiTags('기업 시험')
@Controller('invites')
export class InvitesController {
  constructor(
    private readonly invites: InvitesService,
    private readonly tokens: AccessTokenVerifier,
  ) {}

  @Get(':token')
  @ApiOperation({ summary: '응시 링크의 시험. 로그인하지 않아도 본다' })
  @ApiOkResponse({ standardSchema: examInviteSchema })
  async find(
    @Param('token', { schema: tokenSchema }) token: string,
    @Req() request: Request,
  ): Promise<ExamInvite> {
    const user = await this.tokens.findUser(request);
    return this.invites.findInvite(token, user?.id ?? null);
  }

  @Post(':token/claim')
  @HttpCode(204)
  @UseGuards(UserGuard)
  @ApiOperation({
    summary:
      '동의를 저장하고 초대를 내 계정에 묶는다. 다른 계정에 묶였으면 403, 응시할 수 없으면 409',
  })
  @ApiNoContentResponse()
  claim(
    @Param('token', { schema: tokenSchema }) token: string,
    @Body({ schema: claimInviteSchema }) input: ClaimInvite,
    @User() user: CurrentUser,
  ): Promise<void> {
    return this.invites.claimInvite(token, user.id, input);
  }

  @Post(':token/withdraw')
  @HttpCode(204)
  @UseGuards(UserGuard)
  @ApiOperation({
    summary:
      '동의를 철회하고 이 시험의 기록을 모두 지운다. 다시 응시할 수 없다. 내 계정에 묶인 초대가 아니면 404',
  })
  @ApiNoContentResponse()
  withdraw(
    @Param('token', { schema: tokenSchema }) token: string,
    @User() user: CurrentUser,
  ): Promise<void> {
    return this.invites.withdrawConsent(token, user.id);
  }
}
