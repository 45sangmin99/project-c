import { expect, test } from 'vitest';
import { findDeskObjects } from './desk-objects';
import { type Detection, readDetections } from './object-detector';
import { findPlacementParts } from './placement-parts';
import { createTensor } from './tensors.fixture';

// Objects365의 번호
const PERSON = 1;
const DESK = 10;
const CUP = 11;
const MONITOR = 38;
const SPEAKER = 42;
const PHONE = 62;
const KEYBOARD = 107;
const MOUSE = 116;
const COMPUTER = 160;
const RADIATOR = 176;

/** 왼쪽 위와 오른쪽 아래의 자리로 적는다. */
const detect = (
  classId: number,
  score: number,
  [left, top, right, bottom]: [number, number, number, number],
): Detection => ({
  classId,
  score,
  box: { x: left, y: top, width: right - left, height: bottom - top },
});

const desk = detect(DESK, 0.9, [0.1, 0.5, 0.9, 0.9]);
const monitor = detect(MONITOR, 0.9, [0.3, 0.1, 0.7, 0.6]);

test('컴퓨터와 가구는 빼고, 책상 위의 다른 물건을 이름 없이 돌려준다', () => {
  const found = findDeskObjects([
    desk,
    monitor,
    detect(KEYBOARD, 0.9, [0.3, 0.65, 0.6, 0.75]),
    detect(MOUSE, 0.9, [0.62, 0.65, 0.68, 0.72]),
    detect(COMPUTER, 0.8, [0.72, 0.3, 0.85, 0.7]),
    detect(PERSON, 0.8, [0.2, 0.2, 0.5, 0.8]),
    detect(RADIATOR, 0.7, [0.6, 0.5, 0.9, 0.7]),
    detect(SPEAKER, 0.42, [0.2, 0.6, 0.25, 0.7]),
    detect(CUP, 0.8, [0.15, 0.7, 0.2, 0.8]),
  ]);

  expect(found.map(({ name, score }) => [name, score])).toEqual([
    ['object', 0.8],
    ['object', 0.42],
  ]);
});

test('점수가 낮거나 책상 밖에 있는 것은 뺀다', () => {
  const cup = (score: number, box: [number, number, number, number]) =>
    detect(CUP, score, box);
  const found = findDeskObjects([
    desk,
    cup(0.34, [0.4, 0.7, 0.45, 0.8]),
    // 벽, 바닥, 옆
    cup(0.9, [0.4, 0.1, 0.45, 0.2]),
    cup(0.9, [0.4, 0.9, 0.45, 0.99]),
    cup(0.9, [0.92, 0.7, 0.98, 0.8]),
  ]);

  expect(found).toEqual([]);
});

test('책상을 찾지 못하면 사진 전체에서 찾고, 사진 밖으로 나간 자리는 자른다', () => {
  const [found] = findDeskObjects([detect(CUP, 0.9, [-0.1, 0.9, 0.1, 1.1])]);

  expect(found.box.x).toBe(0);
  expect(found.box.width).toBeCloseTo(0.1);
  expect(found.box.height).toBeCloseTo(0.1);
});

test('화면에 나온 그림은 빼고, 화면 앞에 세운 휴대폰은 찾는다', () => {
  const onScreen: [number, number, number, number] = [0.4, 0.4, 0.5, 0.55];

  expect(
    findDeskObjects([desk, monitor, detect(CUP, 0.9, onScreen)]),
  ).toHaveLength(0);
  expect(
    findDeskObjects([desk, monitor, detect(PHONE, 0.9, onScreen)]),
  ).toHaveLength(1);
});

test('한 자리에 이름을 둘 붙였으면 점수가 높은 이름을 따른다', () => {
  const place: [number, number, number, number] = [0.3, 0.65, 0.6, 0.75];
  const objects = (keyboardScore: number) =>
    findDeskObjects([
      desk,
      detect(KEYBOARD, keyboardScore, place),
      detect(SPEAKER, 0.6, place),
    ]);

  expect(objects(0.9)).toHaveLength(0);
  expect(objects(0.5)).toHaveLength(1);
});

test('배치에서는 점수가 충분한 모니터와 사람만 찾는다', () => {
  const parts = findPlacementParts([
    monitor,
    detect(MONITOR, 0.8, [0.31, 0.1, 0.7, 0.6]),
    detect(PERSON, 0.95, [0, 0.2, 0.3, 1]),
    detect(PERSON, 0.54, [0.8, 0.2, 1, 1]),
    detect(CUP, 0.9, [0.4, 0.7, 0.5, 0.8]),
  ]);

  expect(parts.map(({ name, score }) => [name, score])).toEqual([
    ['person', 0.95],
    ['monitor', 0.9],
  ]);
});

test('자리마다 점수가 가장 높은 이름을 고르고, 가운데로 적힌 상자를 바꾼다', () => {
  const found = readDetections(
    {
      logits: createTensor([1, 3, 2], [-9, -9, 0, 2, 3, 1]),
      pred_boxes: createTensor(
        [1, 3, 4],
        [0, 0, 0, 0, 0.5, 0.5, 0.2, 0.4, 0.1, 0.1, 0.2, 0.2],
      ),
    },
    0.3,
  );

  expect(found.map(({ classId }) => classId)).toEqual([0, 1]);
  expect(found[1].score).toBeCloseTo(0.88);
  expect(found[1].box.x).toBeCloseTo(0.4);
  expect(found[1].box.y).toBeCloseTo(0.3);
});
