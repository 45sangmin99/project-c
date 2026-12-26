import {
  type Box,
  clampToRatio,
  removeOverlaps,
  type ScoredBox,
} from './boxes.js';
import { type RgbImage, toTensor } from './image.js';
import type { Tensors } from './onnx-worker.js';

// D-FINE 소. Objects365의 물건 365가지를 찾는다. 이름은 많지만 자주 헷갈리므로,
// 책상 물건은 여기서 찾은 자리를 object-classifier.ts로 한 번 더 확인한다.

export const DETECTOR_IMAGE_SIZE = 640;
export const DETECTOR_OUTPUTS = ['logits', 'pred_boxes'];
const MAX_OVERLAP = 0.5;

/** 찾은 물건 하나 */
export interface DetectedObject<Name extends string> extends ScoredBox {
  readonly name: Name;
}

/** 찾을 물건마다 모델의 목록에서 해당하는 번호. 하나만 맞아도 찾은 것으로 본다. */
export type ObjectClasses<Name extends string> = readonly {
  readonly name: Name;
  readonly classIds: readonly number[];
}[];

/** 사진은 비율을 무시하고 정사각형으로 늘린 것이다. */
export function createDetectorInputs(image: RgbImage): Tensors {
  return {
    pixel_values: toTensor([image], {
      size: DETECTOR_IMAGE_SIZE,
      channels: ([0, 1, 2] as const).map((source) => ({
        source,
        scale: 1 / 255,
        offset: 0,
      })),
    }),
  };
}

/** minScore 이상인 것을 점수가 높은 것부터 돌려준다. 상자는 사진 밖으로 조금 나갈 수 있다. */
export function readDetections<Name extends string>(
  { logits, pred_boxes: predictedBoxes }: Tensors,
  classes: ObjectClasses<Name>,
  minScore: number,
): DetectedObject<Name>[] {
  const [, placeCount, classCount] = logits.dims;
  const found: DetectedObject<Name>[] = [];
  for (let place = 0; place < placeCount; place++) {
    for (const { name, classIds } of classes) {
      const logit = Math.max(
        ...classIds.map((id) => logits.data[place * classCount + id]),
      );
      const score = 1 / (1 + Math.exp(-logit));
      if (score >= minScore) {
        found.push({ name, score, box: readBox(predictedBoxes.data, place) });
      }
    }
  }
  // 책 위의 휴대폰처럼 이름이 다르면 겹쳐도 둘 다 남긴다.
  return removeOverlaps(
    found,
    MAX_OVERLAP,
    (kept, candidate) => kept.name === candidate.name,
  );
}

/** 모델은 상자를 가운데 x, y와 너비, 높이로 적는다. */
function readBox(values: Float32Array, place: number): Box {
  const [centerX, centerY, width, height] = values.subarray(
    place * 4,
    place * 4 + 4,
  );
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

/** 상자에서 사진 밖으로 나간 부분을 뺀다. */
export function clipToImage({ x, y, width, height }: Box): Box {
  const left = clampToRatio(x);
  const top = clampToRatio(y);
  return {
    x: left,
    y: top,
    width: clampToRatio(x + width) - left,
    height: clampToRatio(y + height) - top,
  };
}
