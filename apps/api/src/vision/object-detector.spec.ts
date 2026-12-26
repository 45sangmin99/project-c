import { expect, test } from 'vitest';
import type { FittedImage } from './image.js';
import {
  createObjectInputs,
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
  { name: 'phone', text: 'cell phone', minScore: 0.3 },
  { name: 'tablet', text: 'tablet computer', minScore: 0.3 },
  { name: null, text: 'laptop', minScore: 0.3 },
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

test('이름이 다른 물건은 겹쳐도 둘 다 남긴다', () => {
  const objects = readObjects(
    createOutputs([
      { scores: [0.8, 0.1, 0.1], box: LEFT },
      { scores: [0.1, 0.6, 0.1], box: LEFT },
      { scores: [0.5, 0.1, 0.1], box: LEFT },
    ]),
    IMAGE,
    PROMPTS,
  );

  expect(objects.map(({ name }) => name)).toEqual(['phone', 'tablet']);
});

test('한 자리에서는 가장 잘 맞는 이름 하나만 쓴다', () => {
  const objects = readObjects(
    createOutputs([{ scores: [0.6, 0.5, 0.1], box: LEFT }]),
    IMAGE,
    PROMPTS,
  );

  expect(objects.map(({ name }) => name)).toEqual(['phone']);
});

test('여백에만 있는 것은 버린다', () => {
  const portrait: FittedImage = {
    pixels: new Uint8Array(),
    width: OBJECT_IMAGE_SIZE / 2,
    height: OBJECT_IMAGE_SIZE,
  };
  const inRight = createOutputs([
    { scores: [0.9, 0.1, 0.1], box: [0.75, 0.5, 0.2, 0.2] },
  ]);
  const inBottom = createOutputs([
    { scores: [0.9, 0.1, 0.1], box: [0.5, 0.75, 0.2, 0.2] },
  ]);

  expect(readObjects(inRight, portrait, PROMPTS)).toEqual([]);
  expect(readObjects(inBottom, IMAGE, PROMPTS)).toEqual([]);
});

test('긴 문구를 잘라도 끝 토큰은 남긴다', () => {
  const END = 49407;
  const encode = (text: string) => ({
    ids: [...Array.from(text, Number), END],
  });
  const image = { pixels: new Uint8Array(), width: 0, height: 0 };

  const inputs = createObjectInputs(image, ['12', '1'.repeat(20)], { encode });

  const ids = Array.from(inputs.input_ids.data, Number);
  const mask = Array.from(inputs.attention_mask.data, Number);
  expect(ids.slice(0, 16)).toEqual([1, 2, END, ...Array(13).fill(0)]);
  expect(mask.slice(0, 16)).toEqual([1, 1, 1, ...Array(13).fill(0)]);
  expect(ids.slice(16)).toEqual([...Array(15).fill(1), END]);
});

test('찾는 물건은 헷갈리는 물건에서 뺀다', () => {
  const prompts = createPrompts([{ name: 'computer', texts: ['laptop'] }]);

  expect(prompts.filter(({ text }) => text === 'laptop')).toEqual([
    { name: 'computer', text: 'laptop', minScore: 0.3 },
  ]);
  expect(prompts).toContainEqual({
    name: null,
    text: 'keyboard',
    minScore: 0.3,
  });
});

test('물건마다 정한 점수부터 찾은 것으로 본다', () => {
  const prompts = createPrompts([
    { name: 'phone', texts: ['cell phone'], minScore: 0.4 },
    { name: 'tablet', texts: ['tablet computer'], minScore: 0.15 },
  ]).filter(({ name, text }) => name !== null || text === 'laptop');
  const outputs = createOutputs([
    { scores: [0.35, 0.1, 0.1], box: LEFT },
    { scores: [0.1, 0.2, 0.1], box: RIGHT },
  ]);

  const found = readObjects(outputs, IMAGE, prompts);

  expect(found.map(({ name }) => name)).toEqual(['tablet']);
});
