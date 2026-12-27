import { Module } from '@nestjs/common';
import { BrowserModelsController } from './browser-models.controller.js';
import { BrowserModelsService } from './browser-models.service.js';

/** 응시자의 브라우저가 돌릴 모델을 내려준다. */
@Module({
  controllers: [BrowserModelsController],
  providers: [BrowserModelsService],
})
export class VisionModule {}
