import { expect, test } from 'vitest';
import type { FittedImage } from './image.js';
import {
  createPrompts,
  OBJECT_IMAGE_SIZE,
  type ObjectPrompt,
  readObjects,
} from './object-detector.js';
import type { Tensors } from './onnx-worker.js';

/** 가로가 세로의 두 배인 사진. 아래 절반은 여백이다. */
const IMAGE: FittedImage = {
  pixels: new Uint8Array(),
  width: OBJECT_IMAGE_SIZE,
  height: OBJECT_IMAGE_SIZE / 2,
};
const PROMPTS: ObjectPrompt<'phone' | 'tablet'>[] = [
  { name: 'phone', text: 'cell phone' },
  { name: 'tablet', text: 'tablet computer' },
  { name: null, text: 'laptop' },
];
const LEFT = [0.25, 0.25, 0.1, 0.2];
const RIGHT = [0.75, 0.25, 0.1, 0.2];

/** 위치마다 문구별 점수(0~1)와 상자(가운데 x, y와 너비, 높이)를 적는다. */
function createOutputs(places: { scores: number[]; box: number[] }[]): Tensors {
  const toLogit = (score: number) => Math.log(score / (1 - score));
  return {
    logits: {
      type: 'float32',
      data: Float32Array.from(places.flatMap((p) => p.scores.map(toLogit))),
      dims: [1, places.length, PROMPTS.length],
    },
    pred_boxes: {
      type: 'float32',
      data: Float32Array.from(places.flatMap((p) => p.box)),
      dims: [1, places.length, 4],
    },
  };
}

test('여백을 뺀 사진 안의 위치를 점수가 높은 것부터 돌려준다', () => {
  const objects = readObjects(
    createOutputs([
      { scores: [0.5, 0.1, 0.1], box: LEFT },
      { scores: [0.1, 0.8, 0.1], box: RIGHT },
      { scores: [0.2, 0.2, 0.2], box: [0.5, 0.25, 0.1, 0.1] },
    ]),
    IMAGE,
    PROMPTS,
  );

  expect(objects.map(({ name }) => name)).toEqual(['tablet', 'phone']);
  expect(objects[0].score).toBeCloseTo(0.8);
  expect(objects[1].box.x).toBeCloseTo(0.2);
  expect(objects[1].box.y).toBeCloseTo(0.3);
  expect(objects[1].box.width).toBeCloseTo(0.1);
  expect(objects[1].box.height).toBeCloseTo(0.4);
});

test('사진 밖으로 나간 상자는 사진 끝까지로 자른다', () => {
  const [{ box }] = readObjects(
    createOutputs([{ scores: [0.9, 0.1, 0.1], box: [0, 0.5, 0.2, 0.2] }]),
    IMAGE,
    PROMPTS,
  );

  expect(box.x).toBe(0);
  expect(box.width).toBeCloseTo(0.1);
  expect(box.y + box.height).toBeCloseTo(1);
});

test('다른 물건과 더 비슷하면 찾은 것으로 보지 않는다', () => {
  const objects = readObjects(
    createOutputs([{ scores: [0.1, 0.5, 0.7], box: LEFT }]),
    IMAGE,
    PROMPTS,
  );

  expect(objects).toEqual([]);
});

test('찾는 물건은 헷갈리는 물건에서 뺀다', () => {
  const prompts = createPrompts([{ name: 'computer', texts: ['laptop'] }]);

  expect(prompts.filter(({ text }) => text === 'laptop')).toEqual([
    { name: 'computer', text: 'laptop' },
  ]);
  expect(prompts).toContainEqual({ name: null, text: 'keyboard' });
});
