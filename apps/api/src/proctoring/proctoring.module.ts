import { Module } from '@nestjs/common';
import { ExpiredSessionCleaner } from './expired-session-cleaner.js';
import { ProctoringController } from './proctoring.controller.js';
import { ProctoringService } from './proctoring.service.js';
import { RecordingStorage } from './recording-storage.js';

@Module({
  controllers: [ProctoringController],
  providers: [ProctoringService, RecordingStorage, ExpiredSessionCleaner],
  exports: [ProctoringService, RecordingStorage],
})
export class ProctoringModule {}
