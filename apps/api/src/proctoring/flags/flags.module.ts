import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';

/** 의심 장면과 담당자의 판단 */
@Module({ imports: [ProctoringModule] })
export class FlagsModule {}
