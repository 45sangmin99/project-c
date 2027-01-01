import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';
import { FlagsController } from './flags.controller.js';
import { FlagSummaryService } from './flag-summary.service.js';
import { FlagsService } from './flags.service.js';

/** 의심 장면과 담당자의 판단 */
@Module({
  imports: [ProctoringModule],
  controllers: [FlagsController],
  providers: [FlagsService, FlagSummaryService],
  exports: [FlagSummaryService],
})
export class FlagsModule {}
