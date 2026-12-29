import { ApplicantsController } from './applicants.controller.js';
import {
  HiringTrialController,
  RecruitingController,
} from './recruiting.controller.js';
import { Module } from '@nestjs/common';
import { CompanyExamsController } from './company-exams.controller.js';
import { CompanyExamsService } from './company-exams.service.js';
import { InvitesController } from './invites.controller.js';
import { InvitesService } from './invites.service.js';

import {
  AssessmentsController,
  AssessmentWorkController,
} from './assessments.controller.js';
import { AssessmentsService } from './assessments.service.js';
import { AssessmentWorkService } from './assessment-work.service.js';

@Module({
  controllers: [
    ApplicantsController,
    RecruitingController,
    HiringTrialController,
    AssessmentsController,
    AssessmentWorkController,
    InvitesController,
    CompanyExamsController,
  ],
  providers: [
    AssessmentsService,
    AssessmentWorkService,
    InvitesService,
    CompanyExamsService,
  ],
  exports: [InvitesService, AssessmentWorkService],
})
export class ExamsModule {}
