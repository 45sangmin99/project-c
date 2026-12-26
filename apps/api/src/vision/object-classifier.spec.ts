import { expect, test } from 'vitest';
import type { RgbImage } from './image.js';
import {
  createClassifierInputs,
  readProbabilities,
  type TextEmbedding,
} from './object-classifier.js';
import type { Tensors } from './onnx-worker.js';

const createOutputs = (vectors: readonly number[][]): Tensors => ({
  pooler_output: {
    data: Float32Array.from(vectors.flat()),
    dims: [vectors.length, vectors[0].length],
  },
});

const TEXTS: TextEmbedding<'phone' | 'book'>[] = [
  { name: 'phone', vector: Float32Array.of(1, 0, 0) },
  { name: 'phone', vector: Float32Array.of(1, 0, 0) },
  { name: 'book', vector: Float32Array.of(0, 1, 0) },
  { name: null, vector: Float32Array.of(0, 0, 1) },
];

test('상자를 네 변으로 12%씩 넓혀 자르고 밝기를 -1에서 1 사이로 바꾼다', async () => {
  // 왼쪽 38칸은 검고 나머지는 흰 가로 100칸짜리 사진
  const image: RgbImage = {
    pixels: Uint8Array.from({ length: 100 * 3 }, (_, i) =>
      Math.floor(i / 3) < 38 ? 0 : 255,
    ),
    width: 100,
    height: 1,
  };
  const box = { y: 0, width: 0.5, height: 1 };

  const { pixel_values: input } = await createClassifierInputs(image, [
    // 0.44 - 0.06 = 0.38이므로 검은 칸은 들어가지 않는다.
    { ...box, x: 0.44 },
    { ...box, x: 0.43 },
  ]);

  expect(input.dims).toEqual([2, 3, 224, 224]);
  const crops = [0, 1].map((index) =>
    input.data.subarray(
      (index * input.data.length) / 2,
      ((index + 1) * input.data.length) / 2,
    ),
  );
  expect(crops[0].every((value) => value === 1)).toBe(true);
  expect(crops[1][0]).toBe(-1);
});

test('같은 물건을 뜻하는 문구의 확률을 더하고, 사진의 벡터는 길이를 1로 맞춘다', () => {
  // 길이가 10이고 phone 쪽을 0.6, book 쪽을 0.8만큼 향한다.
  const outputs = createOutputs([
    [6, 8, 0],
    [6, 8, 0],
  ]);

  const [phone, book] = readProbabilities(outputs, ['phone', 'book'], TEXTS, 5);

  const total = 2 * Math.exp(3) + Math.exp(4) + 1;
  expect(phone).toBeCloseTo((2 * Math.exp(3)) / total);
  expect(book).toBeCloseTo(Math.exp(4) / total);
});

test('다른 물건과 더 비슷하면 확률이 낮고, 배율이 커도 0과 1을 넘지 않는다', () => {
  const [other, same] = readProbabilities(
    createOutputs([
      [0, 0, 1],
      [1, 0, 0],
    ]),
    ['phone', 'phone'],
    TEXTS,
    1000,
  );

  expect(other).toBeCloseTo(0);
  expect(same).toBe(1);
});
