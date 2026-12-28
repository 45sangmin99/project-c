import { Module } from '@nestjs/common';
import { ExamsModule } from '../exams/exams.module.js';
import { ExpiredSessionCleaner } from './expired-session-cleaner.js';
import { FileRetentionService } from './file-retention.service.js';
import { PhoneController } from './phone.controller.js';
import { PhoneService } from './phone.service.js';
import { ProctoringController } from './proctoring.controller.js';
import { ProctoringService } from './proctoring.service.js';
import { ReviewerAuth } from './reviewer/reviewer-auth.js';
import { ReviewerController } from './reviewer/reviewer.controller.js';
import { RecordingStorage } from './recording-storage.js';

@Module({
  imports: [ExamsModule],
  controllers: [ProctoringController, PhoneController, ReviewerController],
  providers: [
    ProctoringService,
    PhoneService,
    RecordingStorage,
    FileRetentionService,
    ReviewerAuth,
    ExpiredSessionCleaner,
  ],
  exports: [ProctoringService, PhoneService, RecordingStorage, ReviewerAuth],
})
export class ProctoringModule {}
