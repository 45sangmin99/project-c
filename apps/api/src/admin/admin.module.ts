import { GenerationController } from './generation.controller.js';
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
    AdminController,
    MembersController,
    ProblemReviewsController,
  ],
  providers: [AdminService, MembersService, ProblemReviewsService],
})
export class AdminModule {}
