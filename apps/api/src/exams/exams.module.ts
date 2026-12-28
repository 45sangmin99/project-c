import { Module } from '@nestjs/common';
import { CompanyExamsController } from './company-exams.controller.js';
import { CompanyExamsService } from './company-exams.service.js';
import { InvitesController } from './invites.controller.js';
import { InvitesService } from './invites.service.js';

@Module({
  controllers: [InvitesController, CompanyExamsController],
  providers: [InvitesService, CompanyExamsService],
  exports: [InvitesService],
})
export class ExamsModule {}
