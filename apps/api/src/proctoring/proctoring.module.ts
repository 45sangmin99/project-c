import { Module } from '@nestjs/common';
import { ExpiredSessionCleaner } from './expired-session-cleaner.js';
import { FileRetentionService } from './file-retention.service.js';
import { PhoneController } from './phone.controller.js';
import { PhoneService } from './phone.service.js';
import { ProctoringController } from './proctoring.controller.js';
import { ProctoringService } from './proctoring.service.js';
import { ReviewerAuth } from './reviewer/reviewer-auth.js';
import { ReviewerController } from './reviewer/reviewer.controller.js';
import { RecordingStorage } from './recording-storage.js';
import { StatusService } from './status/status.service.js';

@Module({
  controllers: [ProctoringController, PhoneController, ReviewerController],
  providers: [
    ProctoringService,
    PhoneService,
    RecordingStorage,
    FileRetentionService,
    ReviewerAuth,
    ExpiredSessionCleaner,
    StatusService,
  ],
  exports: [
    ProctoringService,
    PhoneService,
    RecordingStorage,
    ReviewerAuth,
    StatusService,
  ],
})
export class ProctoringModule {}
