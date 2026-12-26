import { readFile } from 'node:fs/promises';
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Tokenizer } from '@huggingface/tokenizers';
import {
  createFaceInputs,
  FACE_IMAGE_SIZE,
  FACE_OUTPUTS,
  readFaces,
} from './face-detector.js';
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
 * 모델은 처음 부를 때 받는다. 사진을 읽을 수 없으면 InvalidImageError를, 모델을
 * 받거나 돌리지 못하면 다른 Error를 던진다. 어느 쪽이든 서버는 계속 돈다.
 */
@Injectable()
export class VisionService implements OnApplicationShutdown {
  private readonly faceRunner = new ModelRunner({
    file: faceModel,
    outputNames: FACE_OUTPUTS,
    session: { intraOpNumThreads: 1 },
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
  });
  private tokenizer: Promise<Tokenizer> | undefined;

  /** 1초마다 뽑은 웹캠 장면처럼 자주 부르는 곳에서 쓴다. */
  async countFaces(jpeg: Buffer): Promise<number> {
    const image = await fitImage(jpeg, FACE_IMAGE_SIZE);
    return readFaces(await this.faceRunner.run(createFaceInputs(image))).length;
  }

  /**
   * 점수가 높은 것부터 돌려준다. 한 장에 몇 초가 걸리고, 여러 장을 부르면 차례대로
   * 처리한다. 책상 물건은 deskObjects를 넘긴다.
   */
  async findObjects<Name extends string>(
    jpeg: Buffer,
    descriptions: readonly ObjectDescription<Name>[],
  ): Promise<DetectedObject<Name>[]> {
    const image = await fitImage(jpeg, OBJECT_IMAGE_SIZE);
    const prompts = createPrompts(descriptions);
    const inputs = createObjectInputs(
      image,
      prompts.map(({ text }) => text),
      await this.getTokenizer(),
    );
    return readObjects(await this.objectRunner.run(inputs), image, prompts);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([this.faceRunner.close(), this.objectRunner.close()]);
  }

  private getTokenizer(): Promise<Tokenizer> {
    this.tokenizer ??= loadTokenizer().catch((error: unknown) => {
      this.tokenizer = undefined;
      throw error;
    });
    return this.tokenizer;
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
