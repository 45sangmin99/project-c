import { Module } from '@nestjs/common';
import { ProctoringModule } from '../proctoring.module.js';
import { PhotosController } from './photos.controller.js';
import { PhotosService } from './photos.service.js';

/** 시작하기 전에 찍은 사진. 물건과 얼굴은 휴대폰이 확인해서 결과를 함께 보낸다. */
@Module({
  imports: [ProctoringModule],
  controllers: [PhotosController],
  providers: [PhotosService],
})
export class PhotosModule {}
