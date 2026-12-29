import { Module } from '@nestjs/common';
import { CollectorController } from './collector.controller.js';
import { GatewayLink } from './gateway-link.js';
import { PreparationProgress } from './preparation-progress.js';
import { TaskRuntime } from './task-runtime.js';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import { WorkspaceEvents } from './workspace-events.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.js';
import { WorkspaceRelay } from './workspace-relay.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';
import { WorkspaceSubmission } from './workspace-submission.js';
import { WorkspaceWorker } from './workspace-worker.js';
import { WorkspaceController } from './workspace.controller.js';
import { WorkspaceService } from './workspace.service.js';

@Module({
  controllers: [WorkspaceController, CollectorController],
  providers: [
    WorkspaceConfig,
    WorkspaceStore,
    WorkspaceStorage,
    WorkspaceEvents,
    WorkspaceAnalysisService,
    TaskRuntime,
    PreparationProgress,
    GatewayLink,
    WorkspaceService,
    WorkspaceLifecycle,
    WorkspaceSubmission,
    WorkspaceWorker,
    WorkspaceRelay,
  ],
})
export class WorkspaceModule {}
