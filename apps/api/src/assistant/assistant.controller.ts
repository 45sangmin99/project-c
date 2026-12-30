import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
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
  type SuggestionQuery,
  suggestionQuerySchema,
  type SuggestionReply,
  suggestionReplySchema,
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

  @Get('suggestion')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: '홈에서 권할 문제 하나. 풀이 기록도 관심 직무도 없으면 null',
  })
  @ApiOkResponse({ standardSchema: suggestionReplySchema })
  async suggest(
    @Query({ schema: suggestionQuerySchema }) { interest }: SuggestionQuery,
    @User() user: CurrentUser,
  ): Promise<SuggestionReply> {
    return {
      suggestion: await this.assistant.suggest(user.id, interest ?? null),
    };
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
}
