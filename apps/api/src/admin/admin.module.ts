import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { ProblemReviewsController } from './problem-reviews.controller.js';
import { ProblemReviewsService } from './problem-reviews.service.js';

@Module({
  controllers: [AdminController, ProblemReviewsController],
  providers: [AdminService, ProblemReviewsService],
})
export class AdminModule {}
