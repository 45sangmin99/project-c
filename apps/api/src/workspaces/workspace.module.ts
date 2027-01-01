import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { CollectorController } from './collector.controller.js';
import { GatewayLink } from './gateway-link.js';
import { PreparationProgress } from './preparation-progress.js';
import { TaskRuntime } from './task-runtime.js';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import { WorkspaceEvents } from './workspace-events.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.js';
import { PreviewProxy } from './preview-proxy.js';
import { WorkspaceRelay } from './workspace-relay.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';
import { WorkspaceSubmission } from './workspace-submission.js';
import { WorkspaceWorker } from './workspace-worker.js';
import { WorkspaceController } from './workspace.controller.js';
import { WorkspaceService } from './workspace.service.js';
import { EventAnalysis } from './event-analysis.js';
import { GuestService } from './guest.service.js';
import { EventTrialController } from './event-trial.controller.js';
import { GuestAccess } from './guest-access.js';

const shared = [
  WorkspaceConfig,
  WorkspaceStore,
  WorkspaceStorage,
  WorkspaceEvents,
  TaskRuntime,
  GatewayLink,
];
const worker = [WorkspaceLifecycle, WorkspaceSubmission, WorkspaceWorker];

@Module({
  controllers: [EventTrialController, WorkspaceController, CollectorController],
  providers: [
    ...shared,
    GuestService,
    GuestAccess,
    EventAnalysis,
    WorkspaceAnalysisService,
    WorkspaceService,
    PreparationProgress,
    ...(process.env.WORKSPACE_RUNTIME === 'kubernetes'
      ? []
      : [...worker, PreviewProxy, WorkspaceRelay]),
  ],
})
export class WorkspaceModule {}

// 별도 프로세스에는 응시 등록·자료 수집 HTTP 컨트롤러와 감독 기능을 올리지 않는다.
@Module({
  imports: [DatabaseModule],
  providers: [...shared, GuestService, PreparationProgress, ...worker],
})
export class WorkerModule {}

@Module({
  imports: [DatabaseModule, IdentityModule],
  providers: [...shared, PreviewProxy, WorkspaceRelay],
})
export class RelayModule {}
