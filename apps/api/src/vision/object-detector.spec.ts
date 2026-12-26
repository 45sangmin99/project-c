import { expect, test } from 'vitest';
import {
  clipToImage,
  createDetectorInputs,
  DETECTOR_IMAGE_SIZE,
  type ObjectClasses,
  readDetections,
} from './object-detector.js';
import type { Tensors } from './onnx-worker.js';

const CLASS_COUNT = 5;
const CLASSES: ObjectClasses<'phone' | 'earphones'> = [
  { name: 'phone', classIds: [1] },
  { name: 'earphones', classIds: [2, 4] },
];
const LEFT = [0.25, 0.5, 0.1, 0.2];
const RIGHT = [0.75, 0.5, 0.1, 0.2];

interface Place {
  /** 모델의 물건 번호마다 점수(0~1). 적지 않은 것은 거의 0이다. */
  readonly scores: Readonly<Record<number, number>>;
  /** 가운데 x, y와 너비, 높이 */
  readonly box: readonly number[];
}

function createOutputs(places: readonly Place[]): Tensors {
  const toLogit = (score: number) => Math.log(score / (1 - score));
  return {
    logits: {
      data: Float32Array.from(
        places.flatMap(({ scores }) =>
          Array.from({ length: CLASS_COUNT }, (_, id) =>
            toLogit(scores[id] ?? 0.001),
          ),
        ),
      ),
      dims: [1, places.length, CLASS_COUNT],
    },
    pred_boxes: {
      data: Float32Array.from(places.flatMap(({ box }) => box)),
      dims: [1, places.length, 4],
    },
  };
}

test('사진의 밝기를 0에서 1 사이로 바꾼다', () => {
  const pixels = new Uint8Array(DETECTOR_IMAGE_SIZE ** 2 * 3).fill(255);

  const { pixel_values: input } = createDetectorInputs({
    pixels,
    width: DETECTOR_IMAGE_SIZE,
    height: DETECTOR_IMAGE_SIZE,
  });

  expect(input.dims).toEqual([1, 3, 640, 640]);
  expect(input.data.every((value) => value === 1)).toBe(true);
});

test('찾는 물건만 점수가 높은 것부터, 왼쪽 위를 기준으로 한 상자로 돌려준다', () => {
  const found = readDetections(
    createOutputs([
      { scores: { 1: 0.2 }, box: LEFT },
      { scores: { 3: 0.9 }, box: LEFT },
      { scores: { 4: 0.8 }, box: RIGHT },
      { scores: { 1: 0.11 }, box: RIGHT },
    ]),
    CLASSES,
    0.12,
  );

  expect(found.map(({ name }) => name)).toEqual(['earphones', 'phone']);
  expect(found[0].score).toBeCloseTo(0.8);
  expect(found[1].box.x).toBeCloseTo(0.2);
  expect(found[1].box.y).toBeCloseTo(0.4);
  expect(found[1].box.width).toBeCloseTo(0.1);
  expect(found[1].box.height).toBeCloseTo(0.2);
});

test('같은 물건을 겹쳐 찾으면 하나만, 이름이 다르면 둘 다 남긴다', () => {
  const found = readDetections(
    createOutputs([
      { scores: { 1: 0.8, 2: 0.6, 4: 0.7 }, box: LEFT },
      { scores: { 1: 0.5 }, box: LEFT },
      { scores: { 1: 0.4 }, box: RIGHT },
    ]),
    CLASSES,
    0.12,
  );

  expect(found.map(({ name, score }) => [name, +score.toFixed(2)])).toEqual([
    ['phone', 0.8],
    ['earphones', 0.7],
    ['phone', 0.4],
  ]);
});

test('사진 밖으로 나간 상자는 사진 끝까지로 자른다', () => {
  const box = clipToImage({ x: -0.1, y: 0.9, width: 0.3, height: 0.2 });

  expect(box.x).toBe(0);
  expect(box.width).toBeCloseTo(0.2);
  expect(box.y + box.height).toBe(1);
});
