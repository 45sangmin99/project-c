import { GenerationTrialController } from './generation-trial.controller.js';
import { GenerationController } from './generation.controller.js';
import { OperatorAccess, TestAdminDatabase } from './operator-access.js';
import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';
import { ProblemReviewsController } from './problem-reviews.controller.js';
import { ProblemReviewsService } from './problem-reviews.service.js';

@Module({
  controllers: [
    GenerationController,
    GenerationTrialController,
    AdminController,
    MembersController,
    ProblemReviewsController,
  ],
  providers: [
    OperatorAccess,
    TestAdminDatabase,
    AdminService,
    MembersService,
    ProblemReviewsService,
  ],
})
export class AdminModule {}
