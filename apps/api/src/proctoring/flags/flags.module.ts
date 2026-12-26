import { Module } from '@nestjs/common';
import { VisionModule } from '../../vision/vision.module.js';
import { ProctoringModule } from '../proctoring.module.js';
import { FaceAnalyzer } from './face-analyzer.js';
import { FlagsController } from './flags.controller.js';
import { FlagsService } from './flags.service.js';

/** 의심 장면과 담당자의 판단 */
@Module({
  imports: [ProctoringModule, VisionModule],
  controllers: [FlagsController],
  providers: [FlagsService, FaceAnalyzer],
})
export class FlagsModule {}
