import { Module } from '@nestjs/common';
import { PhoneModelsController } from './phone-models.controller.js';
import { PhoneModelsService } from './phone-models.service.js';
import { VisionService } from './vision.service.js';

/** 웹캠 영상에서 얼굴을 세고, 휴대폰이 돌릴 모델을 내려준다. */
@Module({
  controllers: [PhoneModelsController],
  providers: [VisionService, PhoneModelsService],
  exports: [VisionService],
})
export class VisionModule {}
