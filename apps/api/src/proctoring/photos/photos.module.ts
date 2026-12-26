import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';
import { PhotosController } from './photos.controller.js';
import { PhotosService } from './photos.service.js';

/** 시작하기 전에 찍은 사진 */
@Module({
  imports: [ProctoringModule],
  controllers: [PhotosController],
  providers: [PhotosService],
})
export class PhotosModule {}
