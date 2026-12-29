import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type SaveAssessment,
  type ReviewAssessment,
  type SendWork,
  saveAssessmentSchema,
  reviewAssessmentSchema,
  sendWorkSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import { User, UserGuard } from '../identity/user.guard.js';
import type { CurrentUser } from '../identity/access-token.js';
import { AssessmentsService } from './assessments.service.js';
import { AssessmentWorkService } from './assessment-work.service.js';

const id = { schema: z.uuid() };
const token = { schema: z.string().min(1).max(200) };

@UseGuards(UserGuard)
@ApiTags('기업 평가')
@Controller('company/assessments')
export class AssessmentsController {
  constructor(private readonly service: AssessmentsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@User() user: CurrentUser) {
    return this.service.read(user.id);
  }

  @Get(':examId')
  @Header('Cache-Control', 'private, no-store')
  find(@User() user: CurrentUser, @Param('examId', id) examId: string) {
    return this.service.read(user.id, examId);
  }

  @Get(':examId/applicants/:inviteId')
  @Header('Cache-Control', 'private, no-store')
  report(
    @User() user: CurrentUser,
    @Param('examId', id) examId: string,
    @Param('inviteId', id) inviteId: string,
  ) {
    return this.service.read(user.id, examId, inviteId);
  }

  @Post()
  save(
    @User() user: CurrentUser,
    @Body({ schema: saveAssessmentSchema }) input: SaveAssessment,
  ) {
    return this.service.save(user.id, input);
  }

  @Post(':examId/applicants/:inviteId/review')
  @HttpCode(204)
  review(
    @User() user: CurrentUser,
    @Param('examId', id) examId: string,
    @Param('inviteId', id) inviteId: string,
    @Body({ schema: reviewAssessmentSchema }) input: ReviewAssessment,
  ) {
    return this.service.review(user.id, examId, inviteId, input);
  }
}

@UseGuards(UserGuard)
@ApiTags('기업 평가 응시')
@Controller('invites/:token/assessment')
export class AssessmentWorkController {
  constructor(private readonly work: AssessmentWorkService) {}
  @Post('start')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  start(@User() user: CurrentUser, @Param('token', token) value: string) {
    return this.work.start(value, user.id);
  }

  @Post('events')
  @HttpCode(200)
  append(
    @User() user: CurrentUser,
    @Param('token', token) value: string,
    @Body({ schema: sendWorkSchema }) input: SendWork,
  ) {
    return this.work.append(value, user.id, input);
  }
}
