import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';

/** 시작하기 전에 찍은 사진 */
@Module({ imports: [ProctoringModule] })
export class PhotosModule {}
