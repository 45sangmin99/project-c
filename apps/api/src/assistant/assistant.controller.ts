import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AssistantReply,
  assistantReplySchema,
  type AssistantRequest,
  assistantRequestSchema,
  type CoachReply,
  coachReplySchema,
  type GreetingReply,
  greetingReplySchema,
  type GreetingRequest,
  greetingRequestSchema,
  type PracticeActivity,
  practiceActivitySchema,
} from '@project-c/contracts';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { AssistantService } from './assistant.service.js';

@ApiTags('사이트 도우미')
@Controller('practice-assistant')
@UseGuards(UserGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      '공고와 문제를 찾거나 화면을 안내한다. 요청이 많으면 429, 모델이 실패하면 502, 늦으면 504',
  })
  @ApiOkResponse({ standardSchema: assistantReplySchema })
  answer(
    @Body({ schema: assistantRequestSchema }) request: AssistantRequest,
    @User() user: CurrentUser,
  ): Promise<AssistantReply> {
    return this.assistant.answer(user.id, request);
  }

  @Get('activity')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '내 홈에 표시할 제출 날짜와 영역별 점수' })
  @ApiOkResponse({ standardSchema: practiceActivitySchema })
  activity(@User() user: CurrentUser): Promise<PracticeActivity> {
    return this.assistant.activity(user.id);
  }

  @Post('coach')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      '새 평가가 있으면 지난 목표를 확인하고 다음 목표를 정한다. 평가받은 제출이 없으면 null',
  })
  @ApiOkResponse({ standardSchema: coachReplySchema })
  async coach(@User() user: CurrentUser): Promise<CoachReply> {
    return { coach: await this.assistant.coach(user.id) };
  }

  @Post('greeting')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      '풀이 기록, 평가, 준비 목표를 보고 먼저 권할 것 하나를 고른다. 모델 없이 규칙으로 정한다',
  })
  @ApiOkResponse({ standardSchema: greetingReplySchema })
  greet(
    @Body({ schema: greetingRequestSchema }) request: GreetingRequest,
    @User() user: CurrentUser,
  ): Promise<GreetingReply> {
    return this.assistant.greet(user.id, request);
  }
}
