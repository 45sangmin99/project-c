import type { Landmarks, Point } from './face-detector';
import { type PixelImage, type TensorData, toTensor } from './tensors';

// OpenCV SFace. 얼굴을 맞추는 자리와 입력은 OpenCV의 face_recognize.cpp를 따른다.
// https://github.com/opencv/opencv/blob/4.x/modules/objdetect/src/face_recognize.cpp

/** 눈, 코, 입꼬리를 정해진 자리에 맞춘 얼굴의 크기 */
export const ALIGNED_FACE_SIZE = 112;
export const RECOGNIZER_INPUT = 'data';

/** 맞춘 얼굴에서 눈, 코, 입꼬리가 있어야 하는 자리. Landmarks와 순서가 같다. */
const ALIGNED_LANDMARKS: Landmarks = [
  { x: 38.2946, y: 51.6963 },
  { x: 73.5318, y: 51.5014 },
  { x: 56.0252, y: 71.7366 },
  { x: 41.5493, y: 92.3655 },
  { x: 70.7299, y: 92.2041 },
];

/** 캔버스의 setTransform에 a부터 f까지 차례로 넣는 값 */
export interface Transform {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/** 돌리고, 같은 비율로 키우거나 줄이고, 옮겨서 눈, 코, 입꼬리를 정해진 자리에 가장 가깝게 맞춘다. */
export function alignFace(landmarks: Landmarks): Transform {
  const from = getCenter(landmarks);
  const to = getCenter(ALIGNED_LANDMARKS);
  let along = 0;
  let across = 0;
  let spread = 0;
  landmarks.forEach((landmark, index) => {
    const x = landmark.x - from.x;
    const y = landmark.y - from.y;
    const targetX = ALIGNED_LANDMARKS[index].x - to.x;
    const targetY = ALIGNED_LANDMARKS[index].y - to.y;
    along += x * targetX + y * targetY;
    across += x * targetY - y * targetX;
    spread += x * x + y * y;
  });
  const a = along / spread;
  const b = across / spread;
  return {
    a,
    b,
    c: -b,
    d: a,
    e: to.x - (a * from.x - b * from.y),
    f: to.y - (b * from.x + a * from.y),
  };
}

function getCenter(points: Landmarks): Point {
  const sum = points.reduce(
    (total, { x, y }) => ({ x: total.x + x, y: total.y + y }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** 빨강, 초록, 파랑 순서이고 값은 0~255 그대로다. */
export function createRecognizerInput(image: PixelImage): TensorData {
  return toTensor(image, { channels: [0, 1, 2], scale: 1 });
}

/** 두 얼굴의 특징이 가리키는 방향이 얼마나 가까운지. 같으면 1이다. */
export function getSimilarity(a: Float32Array, b: Float32Array): number {
  let product = 0;
  let lengthA = 0;
  let lengthB = 0;
  for (let i = 0; i < a.length; i++) {
    product += a[i] * b[i];
    lengthA += a[i] * a[i];
    lengthB += b[i] * b[i];
  }
  const similarity = product / Math.sqrt(lengthA * lengthB);
  // 소수점 오차로 1을 조금 넘을 수 있다.
  return Math.min(1, Math.max(-1, similarity));
}

/** 같은 사람을 찍은 얼굴마다 비교해 평균을 낸다. 한 장만 비교할 때보다 덜 틀린다. 비교할 얼굴이 없으면 null이다. */
export function getAverageSimilarity(
  features: Float32Array,
  others: readonly Float32Array[],
): number | null {
  if (others.length === 0) {
    return null;
  }
  const sum = others.reduce(
    (total, other) => total + getSimilarity(features, other),
    0,
  );
  return sum / others.length;
}
