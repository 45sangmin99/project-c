import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  createFaceInputs,
  FACE_IMAGE_SIZE,
  FACE_OUTPUTS,
  readFaces,
} from './face-detector.js';
import { fitImage } from './image.js';
import { ModelRunner } from './model-runner.js';
import { faceModel } from './models.js';

/**
 * 웹캠 영상에서 얼굴을 센다. 사진은 이 서버 밖으로 나가지 않는다. 시작하기 전에 찍은 사진의 물건과 얼굴은 휴대폰이
 * 직접 확인한다(apps/web/src/components/proctoring/vision).
 *
 * 모델은 처음 부를 때 받는다. 실패하면 이유에 따라 다른 오류를 던지고, 서버는 계속 돈다.
 * - InvalidImageError: 사진을 읽을 수 없다.
 * - VisionBusyError: 밀린 사진이 많다. 잠시 뒤에 다시 부른다.
 * - ModelUnavailableError: 모델을 받거나 돌리지 못했거나 기한이 지났다.
 */
@Injectable()
export class VisionService implements OnApplicationShutdown {
  private readonly faceRunner = new ModelRunner({
    file: faceModel,
    outputNames: FACE_OUTPUTS,
    session: { intraOpNumThreads: 1 },
    maxRequests: 50,
    timeoutMs: 30_000,
  });

  /** 1초마다 뽑은 웹캠 장면처럼 자주 부르는 곳에서 쓴다. */
  countFaces(jpeg: Buffer): Promise<number> {
    return this.faceRunner.run(async (infer) => {
      const image = await fitImage(jpeg, FACE_IMAGE_SIZE);
      return readFaces(await infer(createFaceInputs(image))).length;
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.faceRunner.close();
  }
}
