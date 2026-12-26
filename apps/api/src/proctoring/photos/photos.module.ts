import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';
import { VisionModule } from '../../vision/vision.module.js';
import { PhotoChecker } from './photo-checker.js';
import { PhotosController } from './photos.controller.js';
import { PhotosService } from './photos.service.js';

/** 시작하기 전에 찍은 사진과, 그 사진에서 물건 찾기 */
@Module({
  imports: [ProctoringModule, VisionModule],
  controllers: [PhotosController],
  providers: [PhotosService, PhotoChecker],
})
export class PhotosModule {}
