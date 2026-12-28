import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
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
  type AuthoredProblemRecord,
  type AuthoredProblems,
  authoredProblemSchema,
  authoredProblemsSchema,
  type Created,
  createdSchema,
  type ProblemContentRecord,
  problemContentSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { AuthoringService } from './authoring.service.js';

const idSchema = z.uuid();

@ApiTags('문제 출제')
@Controller('authored-problems')
@UseGuards(UserGuard)
export class AuthoringController {
  constructor(private readonly authoring: AuthoringService) {}

  @Get()
  @ApiOperation({ summary: '내가 출제한 문제' })
  @ApiOkResponse({ standardSchema: authoredProblemsSchema })
  findAll(@User() user: CurrentUser): Promise<AuthoredProblems> {
    return this.authoring.findProblems(user.id);
  }

  @Get(':problemId')
  @ApiOperation({ summary: '내가 출제한 문제 하나. 다른 사람의 문제면 404' })
  @ApiOkResponse({ standardSchema: authoredProblemSchema })
  find(
    @Param('problemId', { schema: idSchema }) problemId: string,
    @User() user: CurrentUser,
  ): Promise<AuthoredProblemRecord> {
    return this.authoring.findProblem(user.id, problemId);
  }

  @Post()
  @ApiOperation({ summary: '새 문제를 임시 저장한다' })
  @ApiCreatedResponse({ standardSchema: createdSchema })
  create(
    @Body({ schema: problemContentSchema }) content: ProblemContentRecord,
    @User() user: CurrentUser,
  ): Promise<Created> {
    return this.authoring.createProblem(user.id, content);
  }

  @Put(':problemId')
  @HttpCode(204)
  @ApiOperation({
    summary: '고친 내용을 저장한다. 승인을 기다리거나 승인됐으면 409',
  })
  @ApiNoContentResponse()
  save(
    @Param('problemId', { schema: idSchema }) problemId: string,
    @Body({ schema: problemContentSchema }) content: ProblemContentRecord,
    @User() user: CurrentUser,
  ): Promise<void> {
    return this.authoring.saveContent(user.id, problemId, content);
  }

  @Post(':problemId/request')
  @HttpCode(204)
  @ApiOperation({
    summary:
      '내용을 저장하고 공개를 신청한다. 빠진 항목이 있으면 400, 고칠 수 없는 상태면 409',
  })
  @ApiNoContentResponse()
  request(
    @Param('problemId', { schema: idSchema }) problemId: string,
    @Body({ schema: problemContentSchema }) content: ProblemContentRecord,
    @User() user: CurrentUser,
  ): Promise<void> {
    return this.authoring.requestPublish(user.id, problemId, content);
  }

  @Delete(':problemId')
  @HttpCode(204)
  @ApiOperation({
    summary: '지운다. 승인을 기다리거나 승인됐으면 409',
  })
  @ApiNoContentResponse()
  delete(
    @Param('problemId', { schema: idSchema }) problemId: string,
    @User() user: CurrentUser,
  ): Promise<void> {
    return this.authoring.deleteProblem(user.id, problemId);
  }
}
