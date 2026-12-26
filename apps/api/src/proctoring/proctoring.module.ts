import { Module } from '@nestjs/common';
import { ExpiredSessionCleaner } from './expired-session-cleaner.js';
import { FileRetentionService } from './file-retention.service.js';
import { PhoneController } from './phone.controller.js';
import { PhoneService } from './phone.service.js';
import { ProctoringController } from './proctoring.controller.js';
import { ProctoringService } from './proctoring.service.js';
import { RecordingStorage } from './recording-storage.js';

@Module({
  controllers: [ProctoringController, PhoneController],
  providers: [
    ProctoringService,
    PhoneService,
    RecordingStorage,
    FileRetentionService,
    ExpiredSessionCleaner,
  ],
  exports: [ProctoringService, PhoneService, RecordingStorage],
})
export class ProctoringModule {}
