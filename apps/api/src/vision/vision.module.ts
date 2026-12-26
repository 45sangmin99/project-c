import { Module } from '@nestjs/common';
import { VisionService } from './vision.service.js';

/** 사진에서 얼굴 수를 세고 물건을 찾는다. 쓰는 모듈에서 imports에 넣는다. */
@Module({
  providers: [VisionService],
  exports: [VisionService],
})
export class VisionModule {}
