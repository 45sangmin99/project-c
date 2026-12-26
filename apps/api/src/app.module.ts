import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { FlagsModule } from './proctoring/flags/flags.module.js';
import { PhotosModule } from './proctoring/photos/photos.module.js';
import { ProctoringModule } from './proctoring/proctoring.module.js';
import { VisionModule } from './vision/vision.module.js';

@Module({
  imports: [
    DatabaseModule,
    ProctoringModule,
    FlagsModule,
    PhotosModule,
    VisionModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
