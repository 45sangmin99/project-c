import { Module } from '@nestjs/common';
import { ExamsModule } from '../exams/exams.module.js';
import { ExpiredSessionCleaner } from './expired-session-cleaner.js';
import { FileRetentionService } from './file-retention.service.js';
import { LiveController } from './live/live.controller.js';
import { LiveRequests } from './live/live-requests.service.js';
import { PhoneController } from './phone.controller.js';
import { PhoneService } from './phone.service.js';
import { ProctoringController } from './proctoring.controller.js';
import { ProctoringService } from './proctoring.service.js';
import { AccessLog } from './reviewer/access-log.js';
import { ReviewerAccess } from './reviewer/reviewer-access.js';
import { RecordingStorage } from './recording-storage.js';
import { StatusService } from './status/status.service.js';

@Module({
  imports: [ExamsModule],
  controllers: [ProctoringController, PhoneController, LiveController],
  providers: [
    ProctoringService,
    PhoneService,
    RecordingStorage,
    FileRetentionService,
    ReviewerAccess,
    AccessLog,
    ExpiredSessionCleaner,
    StatusService,
    LiveRequests,
  ],
  exports: [
    ProctoringService,
    PhoneService,
    RecordingStorage,
    ReviewerAccess,
    AccessLog,
    StatusService,
  ],
})
export class ProctoringModule {}
