import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AdminMemberDetail,
  adminMemberDetailSchema,
  type AdminMemberQuery,
  adminMemberQuerySchema,
  type AdminMembers,
  adminMembersSchema,
  type SuspendMember,
  suspendMemberSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { OperatorGuard } from './operator-access.js';
import { MembersService } from './members.service.js';

const idSchema = z.uuid();

@ApiTags('운영')
@Controller('admin/members')
@UseGuards(UserGuard, OperatorGuard)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @ApiOperation({
    summary:
      '최근에 가입한 회원부터. 이름, 구분, 로그인 방식, 기업, 정지 여부로 거른다',
  })
  @ApiOkResponse({ standardSchema: adminMembersSchema })
  findAll(
    @Query({ schema: adminMemberQuerySchema }) query: AdminMemberQuery,
  ): Promise<AdminMembers> {
    return this.members.findMembers(query);
  }

  @Get(':memberId')
  @ApiOperation({
    summary: '회원 한 명과 출제한 문제, 정지 상태. 응시한 시험은 보내지 않는다',
  })
  @ApiOkResponse({ standardSchema: adminMemberDetailSchema })
  find(
    @Param('memberId', { schema: idSchema }) memberId: string,
  ): Promise<AdminMemberDetail> {
    return this.members.findMember(memberId);
  }

  @Put(':memberId/suspension')
  @HttpCode(204)
  @ApiOperation({
    summary:
      '이용을 정지한다. 응시 중이면 시험이 끝날 때부터 적용한다. 관리자이거나 이미 정지했으면 409',
  })
  @ApiNoContentResponse()
  suspend(
    @Param('memberId', { schema: idSchema }) memberId: string,
    @Body({ schema: suspendMemberSchema }) input: SuspendMember,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.members.suspend(admin.id, memberId, input);
  }

  @Delete(':memberId/suspension')
  @HttpCode(204)
  @ApiOperation({ summary: '정지를 푼다' })
  @ApiNoContentResponse()
  restore(
    @Param('memberId', { schema: idSchema }) memberId: string,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.members.restore(admin.id, memberId);
  }
}
