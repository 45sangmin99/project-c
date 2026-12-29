import { Module } from '@nestjs/common';
import { WorkspaceConfig } from '../workspaces/workspace-config.js';
import { WorkspaceStorage } from '../workspaces/workspace-storage.js';
import { CatalogController } from './catalog.controller.js';
import { ProblemUploadsController } from './problem-uploads.js';
import { PublicationController } from './publication.controller.js';
import { PublicationWorker } from './publication-worker.js';

@Module({
  controllers: [
    CatalogController,
    ProblemUploadsController,
    PublicationController,
  ],
  providers: [WorkspaceConfig, WorkspaceStorage, PublicationWorker],
})
export class CatalogModule {}
