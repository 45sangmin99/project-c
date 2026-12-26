import { expect, test } from 'vitest';
import { FACE_IMAGE_SIZE, readFaces } from './face-detector.js';
import type { Tensors } from './onnx-worker.js';

interface Cell {
  readonly column: number;
  readonly row: number;
  readonly score: number;
}

/** 한 변이 8, 16, 32픽셀인 칸마다 점수를 돌려주는 모델의 결과를 흉내 낸다. */
function createOutputs(cells: Record<number, Cell[]>): Tensors {
  const outputs: Tensors = {};
  for (const stride of [8, 16, 32]) {
    const columns = FACE_IMAGE_SIZE / stride;
    const scores = new Float32Array(columns * columns);
    for (const { column, row, score } of cells[stride] ?? []) {
      scores[row * columns + column] = score;
    }
    const dims = [1, scores.length, 1];
    outputs[`cls_${stride}`] = { type: 'float32', data: scores, dims };
    outputs[`obj_${stride}`] = { type: 'float32', data: scores, dims };
    outputs[`bbox_${stride}`] = {
      type: 'float32',
      // 0이면 가운데가 칸의 왼쪽 위에 있고 크기는 칸과 같다.
      data: new Float32Array(scores.length * 4),
      dims: [1, scores.length, 4],
    };
  }
  return outputs;
}

test('얼굴이 없으면 빈 목록을 돌려준다', () => {
  expect(readFaces(createOutputs({}))).toEqual([]);
});

test('칸의 위치와 크기로 얼굴의 위치를 계산한다', () => {
  const [face] = readFaces(
    createOutputs({ 32: [{ column: 3, row: 2, score: 0.9 }] }),
  );

  expect(face.score).toBeCloseTo(0.9);
  expect(face.box).toEqual({ x: 80, y: 48, width: 32, height: 32 });
});

test('떨어진 얼굴은 따로 세고 점수가 낮은 것은 세지 않는다', () => {
  const faces = readFaces(
    createOutputs({
      32: [
        { column: 3, row: 2, score: 0.9 },
        { column: 10, row: 2, score: 0.8 },
        { column: 15, row: 15, score: 0.5 },
      ],
    }),
  );

  expect(faces).toHaveLength(2);
});

test('같은 얼굴을 두 번 찾으면 한 명으로 센다', () => {
  const outputs = createOutputs({
    16: [
      { column: 4, row: 4, score: 0.9 },
      { column: 5, row: 4, score: 0.8 },
    ],
  });
  // 두 얼굴의 크기를 네 배로 키워 대부분 겹치게 한다.
  outputs.bbox_16.data.forEach((_, i, sizes) => {
    if (i % 4 >= 2) {
      sizes[i] = Math.log(4);
    }
  });

  expect(readFaces(outputs)).toHaveLength(1);
});
