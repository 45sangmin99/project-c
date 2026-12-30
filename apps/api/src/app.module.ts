import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { AuthoringModule } from './authoring/authoring.module.js';
import { DatabaseModule } from './database/database.module.js';
import { ExamsModule } from './exams/exams.module.js';
import { HealthController } from './health/health.controller.js';
import { IdentityModule } from './identity/identity.module.js';
import { FlagsModule } from './proctoring/flags/flags.module.js';
import { MonitorModule } from './proctoring/monitor/monitor.module.js';
import { PhotosModule } from './proctoring/photos/photos.module.js';
import { ProctoringModule } from './proctoring/proctoring.module.js';
import { VisionModule } from './vision/vision.module.js';
import { WorkspaceModule } from './workspaces/workspace.module.js';
import { CatalogModule } from './catalog/catalog.module.js';

@Module({
  imports: [
    DatabaseModule,
    IdentityModule,
    ExamsModule,
    AuthoringModule,
    AssistantModule,
    ...(process.env.PROBLEM_CATALOG_ENABLED === 'true' ? [CatalogModule] : []),
    AdminModule,
    ProctoringModule,
    FlagsModule,
    MonitorModule,
    PhotosModule,
    VisionModule,
    ...(process.env.WORKSPACES_ENABLED === 'true' ? [WorkspaceModule] : []),
  ],
  controllers: [HealthController],
})
export class AppModule {}
