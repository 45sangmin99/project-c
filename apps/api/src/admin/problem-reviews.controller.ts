import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AdminProblem,
  type AdminProblems,
  adminProblemSchema,
  adminProblemsSchema,
  type ApproveProblem,
  approveProblemSchema,
  type ReturnProblem,
  returnProblemSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { OperatorGuard } from './operator-access.js';
import { ProblemReviewsService } from './problem-reviews.service.js';

const idSchema = z.uuid();

@ApiTags('운영')
@Controller('admin/problems')
@UseGuards(UserGuard, OperatorGuard)
export class ProblemReviewsController {
  constructor(private readonly reviews: ProblemReviewsService) {}

  @Get()
  @ApiOperation({ summary: '승인을 기다리는 문제와 최근에 처리한 문제' })
  @ApiOkResponse({ standardSchema: adminProblemsSchema })
  findAll(): Promise<AdminProblems> {
    return this.reviews.findProblems();
  }

  @Get(':problemId')
  @ApiOperation({ summary: '신청한 적이 있는 문제. 작성 중이면 404' })
  @ApiOkResponse({ standardSchema: adminProblemSchema })
  find(
    @Param('problemId', { schema: idSchema }) problemId: string,
  ): Promise<AdminProblem> {
    return this.reviews.findProblem(problemId);
  }

  @Post(':problemId/approve')
  @HttpCode(204)
  @ApiOperation({ summary: '승인한다. 이미 처리했거나 신청이 바뀌었으면 409' })
  @ApiNoContentResponse()
  approve(
    @Param('problemId', { schema: idSchema }) problemId: string,
    @Body({ schema: approveProblemSchema }) { requestedAt }: ApproveProblem,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.reviews.approve(admin.id, problemId, requestedAt);
  }

  @Post(':problemId/return')
  @HttpCode(204)
  @ApiOperation({
    summary:
      '항목마다 고칠 것을 적어 돌려보낸다. 이미 처리했거나 신청이 바뀌었으면 409',
  })
  @ApiNoContentResponse()
  return(
    @Param('problemId', { schema: idSchema }) problemId: string,
    @Body({ schema: returnProblemSchema }) input: ReturnProblem,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.reviews.returnToAuthor(admin.id, problemId, input);
  }
}
