import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ProctoringModule } from './proctoring/proctoring.module.js';

@Module({
  imports: [DatabaseModule, ProctoringModule],
  controllers: [HealthController],
})
export class AppModule {}
