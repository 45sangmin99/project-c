import { clampToRatio, removeOverlaps, type ScoredBox } from './boxes.js';
import { type FittedImage, toTensor } from './image.js';
import type { Tensors } from './onnx-worker.js';

// OpenCV YuNet. 입력과 결과의 뜻은 OpenCV의 face_detect.cpp를 따른다.
// https://github.com/opencv/opencv/blob/4.x/modules/objdetect/src/face_detect.cpp

export const FACE_IMAGE_SIZE = 640;
const STRIDES = [8, 16, 32];
const MIN_SCORE = 0.7;
const MAX_OVERLAP = 0.3;

export const FACE_OUTPUTS = STRIDES.flatMap((stride) => [
  `cls_${stride}`,
  `obj_${stride}`,
  `bbox_${stride}`,
]);

/** 파랑, 초록, 빨강 순서이고 값은 0~255 그대로다. */
export function createFaceInputs(image: FittedImage): Tensors {
  return {
    input: toTensor(image, {
      size: FACE_IMAGE_SIZE,
      channels: [
        { source: 2, scale: 1, offset: 0 },
        { source: 1, scale: 1, offset: 0 },
        { source: 0, scale: 1, offset: 0 },
      ],
      padding: 0,
    }),
  };
}

/** 상자의 단위는 640픽셀로 맞춘 입력의 픽셀이다. */
export function readFaces(outputs: Tensors): ScoredBox[] {
  const found: ScoredBox[] = [];
  for (const stride of STRIDES) {
    const columns = FACE_IMAGE_SIZE / stride;
    const classScores = outputs[`cls_${stride}`].data;
    const faceScores = outputs[`obj_${stride}`].data;
    const boxes = outputs[`bbox_${stride}`].data;
    for (let i = 0; i < classScores.length; i++) {
      const score = Math.sqrt(
        clampToRatio(Number(classScores[i])) *
          clampToRatio(Number(faceScores[i])),
      );
      if (score < MIN_SCORE) {
        continue;
      }
      const [x, y, width, height] = Array.from(
        boxes.subarray(i * 4, i * 4 + 4),
        Number,
      );
      const boxWidth = Math.exp(width) * stride;
      const boxHeight = Math.exp(height) * stride;
      found.push({
        score,
        box: {
          x: ((i % columns) + x) * stride - boxWidth / 2,
          y: (Math.floor(i / columns) + y) * stride - boxHeight / 2,
          width: boxWidth,
          height: boxHeight,
        },
      });
    }
  }
  return removeOverlaps(found, MAX_OVERLAP);
}
