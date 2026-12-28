import { expect, test } from 'vitest';
import { FACE_IMAGE_SIZE, findFaces, findLargestFace } from './face-detector';
import {
  alignFace,
  createRecognizerInput,
  getSimilarity,
} from './face-recognizer';
import { getHeadYaw } from './head-yaw';
import type { TensorData } from './tensors';
import { createTensor } from './tensors.fixture';

/** 아무것도 찾지 못한 YuNet의 결과 */
function createOutputs(): Record<string, TensorData> {
  return Object.fromEntries(
    [8, 16, 32].flatMap((stride) => {
      const count = (FACE_IMAGE_SIZE / stride) ** 2;
      return [
        [`cls_${stride}`, createTensor([1, count, 1])],
        [`obj_${stride}`, createTensor([1, count, 1])],
        [`bbox_${stride}`, createTensor([1, count, 4])],
        [`kps_${stride}`, createTensor([1, count, 10])],
      ];
    }),
  );
}

/** 32픽셀 간격의 칸에 정사각형 얼굴을 넣는다. */
function addFace(
  outputs: Record<string, TensorData>,
  { column, row, size }: { column: number; row: number; size: number },
): void {
  const index = row * (FACE_IMAGE_SIZE / 32) + column;
  outputs.cls_32.data[index] = 0.9;
  outputs.obj_32.data[index] = 0.9;
  outputs.bbox_32.data.set(
    [0.5, 0.5, Math.log(size / 32), Math.log(size / 32)],
    index * 4,
  );
  outputs.kps_32.data.set([0, 0, 1, 0, 0.5, 0.5, 0, 1, 1, 1], index * 10);
}

test('운전면허증의 작은 사진 대신 가장 큰 얼굴과 눈, 코, 입꼬리를 돌려준다', () => {
  const outputs = createOutputs();
  expect(findLargestFace(outputs)).toBeUndefined();
  addFace(outputs, { column: 15, row: 10, size: 40 });
  addFace(outputs, { column: 3, row: 4, size: 160 });

  const face = findLargestFace(outputs);

  expect(face?.box.width).toBeCloseTo(160);
  expect(face?.box.x).toBeCloseTo(3.5 * 32 - 80);
  expect(face?.landmarks).toEqual([
    { x: 96, y: 128 },
    { x: 128, y: 128 },
    { x: 112, y: 144 },
    { x: 96, y: 160 },
    { x: 128, y: 160 },
  ]);
});

test('웹캠에 나온 얼굴을 모두 세되, 점수가 낮은 것은 세지 않는다', () => {
  const outputs = createOutputs();
  expect(findFaces(outputs)).toHaveLength(0);
  addFace(outputs, { column: 15, row: 10, size: 40 });
  addFace(outputs, { column: 3, row: 4, size: 160 });
  expect(findFaces(outputs)).toHaveLength(2);

  // 신분증에서는 찾는 점수(0.65)지만, 웹캠에서는 사람으로 세지 않는다.
  outputs.cls_32.data.fill(0);
  outputs.cls_32.data[4 * (FACE_IMAGE_SIZE / 32) + 3] = 0.47;
  expect(findLargestFace(outputs)?.score).toBeCloseTo(0.65, 2);
  expect(findFaces(outputs)).toHaveLength(0);
});

test('돌아가고 크기가 다른 얼굴도 정해진 자리에 맞춘다', () => {
  // SFace가 정한 자리
  const aligned = [
    { x: 38.2946, y: 51.6963 },
    { x: 73.5318, y: 51.5014 },
    { x: 56.0252, y: 71.7366 },
    { x: 41.5493, y: 92.3655 },
    { x: 70.7299, y: 92.2041 },
  ];
  // 20도 돌리고 3배로 키워 옮긴다.
  const angle = (20 * Math.PI) / 180;
  const taken = aligned.map(({ x, y }) => ({
    x: 3 * (x * Math.cos(angle) - y * Math.sin(angle)) + 200,
    y: 3 * (x * Math.sin(angle) + y * Math.cos(angle)) + 50,
  }));

  const { a, b, c, d, e, f } = alignFace(taken);

  taken.forEach(({ x, y }, index) => {
    expect(a * x + c * y + e).toBeCloseTo(aligned[index].x, 3);
    expect(b * x + d * y + f).toBeCloseTo(aligned[index].y, 3);
  });
});

test('SFace에는 빨강, 초록, 파랑을 0~255 그대로 넣는다', () => {
  const { data, dims } = createRecognizerInput({
    data: Uint8ClampedArray.of(1, 2, 3, 255, 10, 20, 30, 255),
    width: 2,
    height: 1,
  });

  expect(dims).toEqual([1, 3, 1, 2]);
  expect([...data]).toEqual([1, 10, 2, 20, 3, 30]);
});

test('크기와 상관없이 방향이 같으면 1, 반대면 -1이다', () => {
  const feature = Float32Array.of(1, 2, 3);

  expect(getSimilarity(feature, Float32Array.of(2, 4, 6))).toBeCloseTo(1);
  expect(getSimilarity(feature, feature)).toBeLessThanOrEqual(1);
  expect(getSimilarity(feature, Float32Array.of(-1, -2, -3))).toBeCloseTo(-1);
  expect(
    getSimilarity(Float32Array.of(1, 0), Float32Array.of(0, 1)),
  ).toBeCloseTo(0);
});

test('고개를 옆으로 돌린 각도를 재고, 고개를 기울이거나 숙인 것은 넣지 않는다', () => {
  /** 두 눈의 가운데에서 코가 앞으로 0.51 나온 얼굴을 돌리고, 화면에서 기울인다. 두 눈 사이는 1이다. */
  const createFace = (yaw: number, roll = 0, noseDown = 0.6) => {
    const turn = (yaw * Math.PI) / 180;
    const tilt = (roll * Math.PI) / 180;
    return [
      [-0.5 * Math.cos(turn), 0],
      [0.5 * Math.cos(turn), 0],
      [0.51 * Math.sin(turn), noseDown],
    ].map(([x, y]) => ({
      x: 300 + 80 * (x * Math.cos(tilt) - y * Math.sin(tilt)),
      y: 200 + 80 * (x * Math.sin(tilt) + y * Math.cos(tilt)),
    }));
  };
  for (const yaw of [-60, -30, 0, 15, 45]) {
    expect(getHeadYaw(createFace(yaw))).toBe(yaw);
    expect(getHeadYaw(createFace(yaw, 25))).toBe(yaw);
    expect(getHeadYaw(createFace(yaw, 0, 0.9))).toBe(yaw);
  }
  const point = { x: 1, y: 1 };
  expect(getHeadYaw([point, point, point])).toBeNull();
});
