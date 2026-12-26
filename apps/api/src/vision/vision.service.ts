import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { DeskItem, DetectedPart } from '@project-c/contracts';
import {
  DESK_TEXT_SCALE,
  deskClasses,
  deskTexts,
  MAX_CANDIDATES,
  MIN_CANDIDATE_SCORE,
  MIN_DESK_SCORE,
} from './desk-objects.js';
import {
  createFaceInputs,
  FACE_IMAGE_SIZE,
  FACE_OUTPUTS,
  readFaces,
} from './face-detector.js';
import { decodeImage, fitImage, stretchImage } from './image.js';
import { ModelRunner } from './model-runner.js';
import { classifierModel, detectorModel, faceModel } from './models.js';
import {
  CLASSIFIER_OUTPUTS,
  createClassifierInputs,
  readProbabilities,
} from './object-classifier.js';
import {
  clipToImage,
  createDetectorInputs,
  type DetectedObject,
  DETECTOR_IMAGE_SIZE,
  DETECTOR_OUTPUTS,
  readDetections,
} from './object-detector.js';
import { MIN_PLACEMENT_SCORE, placementClasses } from './placement-parts.js';

/** 물건을 찾는 두 모델이 함께 쓰는 설정 */
const OBJECT_OPTIONS = {
  session: {
    intraOpNumThreads: 2,
    // 켜 두면 한 번 쓴 메모리를 계속 잡고 있다.
    enableCpuMemArena: false,
    enableMemPattern: false,
  },
  maxRequests: 10,
  timeoutMs: 2 * 60_000,
};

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
  /** 물건의 자리를 찾는다. */
  private readonly detectorRunner = new ModelRunner({
    ...OBJECT_OPTIONS,
    file: detectorModel,
    outputNames: DETECTOR_OUTPUTS,
  });
  /** 그 자리에 있는 것이 찾는 물건이 맞는지 다시 본다. */
  private readonly classifierRunner = new ModelRunner({
    ...OBJECT_OPTIONS,
    file: classifierModel,
    outputNames: CLASSIFIER_OUTPUTS,
  });

  /** 1초마다 뽑은 웹캠 장면처럼 자주 부르는 곳에서 쓴다. */
  countFaces(jpeg: Buffer): Promise<number> {
    return this.faceRunner.run(async (infer) => {
      const image = await fitImage(jpeg, FACE_IMAGE_SIZE);
      return readFaces(await infer(createFaceInputs(image))).length;
    });
  }

  /**
   * 시험 전에 치워야 하는 물건을 점수가 높은 것부터 돌려준다. 점수는 그 물건일 확률이다. 여러 장을 부르면 차례대로
   * 처리한다.
   */
  findDeskObjects(jpeg: Buffer): Promise<DetectedObject<DeskItem>[]> {
    // 두 모델을 모두 쓸 때까지 앞의 자리를 돌려주지 않는다. 그래서 기한과 대기열의 한도가 전체에 적용된다.
    return this.detectorRunner.run(async (infer) => {
      const stretched = await stretchImage(jpeg, DETECTOR_IMAGE_SIZE);
      // 후보가 없는 사진에서도 모델이 없다는 것을 알린다.
      await this.classifierRunner.prepare();
      const candidates = readDetections(
        await infer(createDetectorInputs(stretched)),
        deskClasses,
        MIN_CANDIDATE_SCORE,
      ).slice(0, MAX_CANDIDATES);
      if (candidates.length === 0) {
        return [];
      }
      const scores = await this.classify(jpeg, candidates);
      return candidates
        .map(({ name, box }, index) => ({
          name,
          score: scores[index],
          box: clipToImage(box),
        }))
        .filter(({ score }) => score >= MIN_DESK_SCORE)
        .toSorted((a, b) => b.score - a.score);
    });
  }

  /** 휴대폰을 옆에 세우고 찍은 사진에서 모니터와 상반신을 찾아 점수가 높은 것부터 돌려준다. */
  findPlacementParts(jpeg: Buffer): Promise<DetectedObject<DetectedPart>[]> {
    return this.detectorRunner.run(async (infer) => {
      const stretched = await stretchImage(jpeg, DETECTOR_IMAGE_SIZE);
      const parts = readDetections(
        await infer(createDetectorInputs(stretched)),
        placementClasses,
        MIN_PLACEMENT_SCORE,
      );
      return parts.map((part) => ({ ...part, box: clipToImage(part.box) }));
    });
  }

  /** 후보마다 그 이름의 물건일 확률을 돌려준다. */
  private classify(
    jpeg: Buffer,
    candidates: readonly DetectedObject<DeskItem>[],
  ): Promise<number[]> {
    return this.classifierRunner.run(async (infer) => {
      const inputs = await createClassifierInputs(
        await decodeImage(jpeg),
        candidates.map(({ box }) => box),
      );
      return readProbabilities(
        await infer(inputs),
        candidates.map(({ name }) => name),
        deskTexts,
        DESK_TEXT_SCALE,
      );
    });
  }

  /** 첫 응시자가 모델을 받는 동안 기다리지 않도록 서버를 켤 때 부른다. */
  async prepareObjectModels(): Promise<void> {
    await Promise.all([
      this.detectorRunner.prepare(),
      this.classifierRunner.prepare(),
    ]);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([
      this.faceRunner.close(),
      this.detectorRunner.close(),
      this.classifierRunner.close(),
    ]);
  }
}
