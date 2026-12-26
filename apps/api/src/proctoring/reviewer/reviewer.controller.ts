import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type LoginReviewer, loginReviewerSchema } from '@project-c/contracts';
import type { Response } from 'express';
import { ReviewerGuard } from '../session-guards.js';
import {
  REVIEWER_COOKIE_NAME,
  ReviewerAuth,
  reviewerCookieOptions,
} from './reviewer-auth.js';

@ApiTags('시험 감독')
@Controller('proctoring/reviewer')
export class ReviewerController {
  constructor(private readonly auth: ReviewerAuth) {}

  @Get()
  @HttpCode(204)
  @UseGuards(ReviewerGuard)
  @ApiOperation({ summary: '담당자로 로그인했는지. 아니면 401' })
  @ApiNoContentResponse()
  check(): void {
    // 가드를 통과했으면 담당자다.
  }

  @Post('login')
  @HttpCode(204)
  @ApiOperation({
    summary:
      '담당자 로그인. 쿠키를 함께 준다. 틀리면 401, 1분에 다섯 번 틀리면 429',
  })
  @ApiNoContentResponse()
  async login(
    @Body({ schema: loginReviewerSchema }) { password }: LoginReviewer,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const result = await this.auth.login(password);
    switch (result.status) {
      case 'accepted':
        response.cookie(
          REVIEWER_COOKIE_NAME,
          result.token,
          reviewerCookieOptions,
        );
        return;
      case 'wrong':
        throw new UnauthorizedException('비밀번호가 맞지 않습니다.');
      case 'limited':
        throw new HttpException(
          '여러 번 틀렸습니다. 1분 뒤에 다시 시도하세요.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      default:
        throw new Error(`처리하지 않은 결과: ${result satisfies never}`);
    }
  }
}
