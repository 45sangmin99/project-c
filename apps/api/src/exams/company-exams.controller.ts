import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type CompanyExams, companyExamsSchema } from '@project-c/contracts';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { CompanyExamsService } from './company-exams.service.js';

@ApiTags('기업 시험')
@Controller('company')
export class CompanyExamsController {
  constructor(private readonly companyExams: CompanyExamsService) {}

  @Get('exams')
  @UseGuards(UserGuard)
  @ApiOperation({
    summary: '내가 속한 기업의 시험과 지원자. 속한 기업이 없으면 빈 목록',
  })
  @ApiOkResponse({ standardSchema: companyExamsSchema })
  find(@User() user: CurrentUser): Promise<CompanyExams> {
    return this.companyExams.findExams(user.id);
  }
}
