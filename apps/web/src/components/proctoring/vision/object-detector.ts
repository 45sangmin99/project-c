import type { Box, ScoredBox } from './boxes';
import {
  type PixelImage,
  type TensorData,
  type Tensors,
  toTensor,
} from './tensors';

// D-FINE 소. Objects365의 물건 365가지를 찾는다. 자리는 잘 찾지만 이름은 자주 틀린다.

/** 사진은 비율을 무시하고 이 크기의 정사각형으로 늘린다. */
export const DETECTOR_IMAGE_SIZE = 640;
export const DETECTOR_INPUT = 'pixel_values';

/** 찾은 자리 하나와, 그 자리에 가장 어울리는 이름의 번호 */
export interface Detection extends ScoredBox {
  readonly classId: number;
}

export function createDetectorInput(image: PixelImage): TensorData {
  return toTensor(image, { channels: [0, 1, 2], scale: 1 / 255 });
}

/** minScore 이상인 자리를 점수가 높은 것부터 돌려준다. 상자는 사진 밖으로 조금 나갈 수 있다. */
export function readDetections(
  { logits, pred_boxes: predictedBoxes }: Tensors,
  minScore: number,
): Detection[] {
  const [, placeCount, classCount] = logits.dims;
  const found: Detection[] = [];
  for (let place = 0; place < placeCount; place++) {
    const start = place * classCount;
    let classId = 0;
    for (let id = 1; id < classCount; id++) {
      if (logits.data[start + id] > logits.data[start + classId]) {
        classId = id;
      }
    }
    const score = 1 / (1 + Math.exp(-logits.data[start + classId]));
    if (score >= minScore) {
      found.push({ classId, score, box: readBox(predictedBoxes.data, place) });
    }
  }
  return found.sort((a, b) => b.score - a.score);
}

/** 모델은 상자를 가운데 x, y와 너비, 높이로 적는다. */
function readBox(values: Float32Array, place: number): Box {
  const [centerX, centerY, width, height] = values.subarray(
    place * 4,
    place * 4 + 4,
  );
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}
