import { clampToRatio, removeOverlaps, type ScoredBox } from './boxes';
import {
  type PixelImage,
  type TensorData,
  type Tensors,
  toTensor,
} from './tensors';

// OpenCV YuNet. 입력과 결과의 뜻은 OpenCV의 face_detect.cpp를 따른다.
// https://github.com/opencv/opencv/blob/4.x/modules/objdetect/src/face_detect.cpp
// 휴대폰은 신분증과 비교할 얼굴을 찾고, 컴퓨터는 웹캠에 나온 얼굴을 센다.

/** 사진의 비율을 유지해 이 크기의 정사각형 왼쪽 위에 맞추고, 남는 곳은 검게 둔다. */
export const FACE_IMAGE_SIZE = 640;
export const FACE_INPUT = 'input';
const STRIDES = [8, 16, 32];
/** 웹캠에 나온 사람을 셀 때의 기준 */
const MIN_COUNTED_SCORE = 0.7;
/** 신분증의 사진은 작고 흐려서 조금 낮게 본다. */
const MIN_COMPARED_SCORE = 0.6;
const MAX_OVERLAP = 0.3;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** 사진에서 왼쪽 눈, 오른쪽 눈, 코끝, 왼쪽 입꼬리, 오른쪽 입꼬리 순서. 그 사람의 왼쪽이 아니라 사진의 왼쪽이다. */
export type Landmarks = readonly Point[];
const LANDMARK_COUNT = 5;

/** 단위는 모델에 넣은 정사각형의 픽셀이다. */
export interface Face extends ScoredBox {
  readonly landmarks: Landmarks;
}

/** 파랑, 초록, 빨강 순서이고 값은 0~255 그대로다. */
export function createFaceInput(image: PixelImage): TensorData {
  return toTensor(image, { channels: [2, 1, 0], scale: 1 });
}

/** 얼굴이 여럿이면 가장 큰 것. 운전면허증에는 작은 사진이 하나 더 있다. */
export function findLargestFace(outputs: Tensors): Face | undefined {
  const [largest] = readFaces(outputs, MIN_COMPARED_SCORE).sort(
    (a, b) => b.box.width * b.box.height - a.box.width * a.box.height,
  );
  return largest;
}

/** 웹캠에 나온 모든 얼굴. 포스터나 화면 속 얼굴도 들어 있다. */
export function findFaces(outputs: Tensors): Face[] {
  return readFaces(outputs, MIN_COUNTED_SCORE);
}

function readFaces(outputs: Tensors, minScore: number): Face[] {
  const found: Face[] = [];
  for (const stride of STRIDES) {
    const columns = FACE_IMAGE_SIZE / stride;
    const classScores = outputs[`cls_${stride}`].data;
    const faceScores = outputs[`obj_${stride}`].data;
    const boxes = outputs[`bbox_${stride}`].data;
    const points = outputs[`kps_${stride}`].data;
    for (let i = 0; i < classScores.length; i++) {
      const score = Math.sqrt(
        clampToRatio(classScores[i]) * clampToRatio(faceScores[i]),
      );
      if (score < minScore) {
        continue;
      }
      const column = i % columns;
      const row = Math.floor(i / columns);
      const [x, y, logWidth, logHeight] = boxes.subarray(i * 4, i * 4 + 4);
      const width = Math.exp(logWidth) * stride;
      const height = Math.exp(logHeight) * stride;
      const start = i * LANDMARK_COUNT * 2;
      found.push({
        score,
        box: {
          x: (column + x) * stride - width / 2,
          y: (row + y) * stride - height / 2,
          width,
          height,
        },
        landmarks: Array.from({ length: LANDMARK_COUNT }, (_, index) => ({
          x: (column + points[start + index * 2]) * stride,
          y: (row + points[start + index * 2 + 1]) * stride,
        })),
      });
    }
  }
  return removeOverlaps(found, MAX_OVERLAP);
}
