import { readFile } from 'node:fs/promises';
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Tokenizer } from '@huggingface/tokenizers';
import {
  createFaceInputs,
  FACE_IMAGE_SIZE,
  FACE_OUTPUTS,
  readFaces,
} from './face-detector.js';
import { CachedLoader } from './cached-loader.js';
import { fitImage } from './image.js';
import { ensureFile } from './model-files.js';
import { ModelRunner } from './model-runner.js';
import {
  faceModel,
  objectModel,
  objectTokenizer,
  objectTokenizerConfig,
} from './models.js';
import {
  createObjectInputs,
  createPrompts,
  type DetectedObject,
  OBJECT_IMAGE_SIZE,
  OBJECT_OUTPUTS,
  type ObjectDescription,
  readObjects,
} from './object-detector.js';

/**
 * 사진에서 얼굴과 물건을 찾는다. 사진은 이 서버 밖으로 나가지 않는다.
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
  private readonly objectRunner = new ModelRunner({
    file: objectModel,
    outputNames: OBJECT_OUTPUTS,
    session: {
      intraOpNumThreads: 2,
      // 켜 두면 한 번 쓴 메모리 약 4GB를 계속 잡고 있다.
      enableCpuMemArena: false,
      enableMemPattern: false,
    },
    maxRequests: 10,
    timeoutMs: 2 * 60_000,
  });
  private readonly tokenizer = new CachedLoader(loadTokenizer);

  /** 1초마다 뽑은 웹캠 장면처럼 자주 부르는 곳에서 쓴다. */
  countFaces(jpeg: Buffer): Promise<number> {
    return this.faceRunner.run(async (infer) => {
      const image = await fitImage(jpeg, FACE_IMAGE_SIZE);
      return readFaces(await infer(createFaceInputs(image))).length;
    });
  }

  /**
   * 점수가 높은 것부터 돌려준다. 한 장에 몇 초가 걸리고, 여러 장을 부르면 차례대로
   * 처리한다. 책상 물건은 deskObjects를 넘긴다.
   */
  findObjects<Name extends string>(
    jpeg: Buffer,
    descriptions: readonly ObjectDescription<Name>[],
  ): Promise<DetectedObject<Name>[]> {
    const prompts = createPrompts(descriptions);
    return this.objectRunner.run(async (infer) => {
      const image = await fitImage(jpeg, OBJECT_IMAGE_SIZE);
      const inputs = createObjectInputs(
        image,
        prompts.map(({ text }) => text),
        await this.tokenizer.get(),
      );
      return readObjects(await infer(inputs), image, prompts);
    });
  }

  /** 첫 응시자가 모델을 받는 동안 기다리지 않도록 서버를 켤 때 부른다. */
  async prepareObjectModel(): Promise<void> {
    await Promise.all([this.objectRunner.prepare(), this.tokenizer.get()]);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([this.faceRunner.close(), this.objectRunner.close()]);
  }
}

async function loadTokenizer(): Promise<Tokenizer> {
  await Promise.all([
    ensureFile(objectTokenizer),
    ensureFile(objectTokenizerConfig),
  ]);
  return new Tokenizer(
    JSON.parse(await readFile(objectTokenizer.path, 'utf8')),
    JSON.parse(await readFile(objectTokenizerConfig.path, 'utf8')),
  );
}
