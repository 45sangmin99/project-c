import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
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
  type AdminMemberQuery,
  adminMemberQuerySchema,
  type AdminMembers,
  adminMembersSchema,
  type AdminOrganizations,
  adminOrganizationsSchema,
  type AdminOverview,
  adminOverviewSchema,
  type Created,
  createdSchema,
  type OrganizationInput,
  organizationInputSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { AdminGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';

const idSchema = z.uuid();

@ApiTags('운영')
@Controller('admin')
@UseGuards(UserGuard, AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: '회원, 기업, 시험, 응시의 수' })
  @ApiOkResponse({ standardSchema: adminOverviewSchema })
  findOverview(): Promise<AdminOverview> {
    return this.admin.findOverview();
  }

  @Get('members')
  @ApiOperation({ summary: '최근에 가입한 회원부터. 이름으로 찾을 수 있다' })
  @ApiOkResponse({ standardSchema: adminMembersSchema })
  findMembers(
    @Query({ schema: adminMemberQuerySchema }) { q }: AdminMemberQuery,
  ): Promise<AdminMembers> {
    return this.admin.findMembers(q);
  }

  @Get('organizations')
  @ApiOperation({ summary: '기업과 담당자' })
  @ApiOkResponse({ standardSchema: adminOrganizationsSchema })
  findOrganizations(): Promise<AdminOrganizations> {
    return this.admin.findOrganizations();
  }

  @Post('organizations')
  @ApiOperation({ summary: '기업을 등록한다' })
  @ApiCreatedResponse({ standardSchema: createdSchema })
  createOrganization(
    @Body({ schema: organizationInputSchema }) input: OrganizationInput,
    @User() admin: CurrentUser,
  ): Promise<Created> {
    return this.admin.createOrganization(admin.id, input);
  }

  @Put('organizations/:organizationId')
  @HttpCode(204)
  @ApiOperation({ summary: '기업의 이름과 연락처를 고친다' })
  @ApiNoContentResponse()
  updateOrganization(
    @Param('organizationId', { schema: idSchema }) organizationId: string,
    @Body({ schema: organizationInputSchema }) input: OrganizationInput,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.admin.updateOrganization(admin.id, organizationId, input);
  }

  @Put('organizations/:organizationId/reviewers/:userId')
  @HttpCode(204)
  @ApiOperation({
    summary: '담당자로 넣는다. 그 기업의 지원자를 볼 수 있게 된다',
  })
  @ApiNoContentResponse()
  addReviewer(
    @Param('organizationId', { schema: idSchema }) organizationId: string,
    @Param('userId', { schema: idSchema }) userId: string,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.admin.addReviewer(admin.id, { organizationId, userId });
  }

  @Delete('organizations/:organizationId/reviewers/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: '담당자에서 뺀다' })
  @ApiNoContentResponse()
  removeReviewer(
    @Param('organizationId', { schema: idSchema }) organizationId: string,
    @Param('userId', { schema: idSchema }) userId: string,
    @User() admin: CurrentUser,
  ): Promise<void> {
    return this.admin.removeReviewer(admin.id, { organizationId, userId });
  }
}
