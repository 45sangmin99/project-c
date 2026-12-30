import { Module } from '@nestjs/common';
import { AssistantController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { CoachService } from './coach.service.js';
import { PracticeLibrary } from './practice-library.js';

@Module({
  controllers: [AssistantController],
  providers: [AssistantService, CoachService, PracticeLibrary],
})
export class AssistantModule {}
