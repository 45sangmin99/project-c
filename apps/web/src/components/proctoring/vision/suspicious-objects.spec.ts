import { expect, test } from 'vitest';
import type { Detection } from './object-detector';
import {
  dropOwnBody,
  findSuspiciousObjects,
  findSurroundingClutter,
} from './suspicious-objects';

const [PERSON, BOOK, MONITOR, PHONE, LAMP] = [1, 19, 38, 62, 28];

const detect = (
  classId: number,
  score: number,
  [x, y, width, height]: readonly [number, number, number, number],
): Detection => ({ classId, score, box: { x, y, width, height } });

const findNames = (...detections: Detection[]) =>
  findSurroundingClutter(detections).map(({ name }) => name);

test('시험에 쓸 만한 물건만 찾고, 이름은 알리지 않는다', () => {
  const found = findSuspiciousObjects([
    detect(PHONE, 0.4, [0.1, 0.1, 0.1, 0.1]),
    detect(LAMP, 0.9, [0.5, 0.1, 0.2, 0.4]),
    detect(PHONE, 0.2, [0.8, 0.8, 0.1, 0.1]),
  ]);

  expect(found).toEqual([
    {
      name: 'object',
      score: 0.4,
      box: expect.objectContaining({ x: expect.closeTo(0.1) }),
    },
  ]);
});

test('멀리 있는 책장의 작은 책은 치우라고 하지 않는다', () => {
  expect(findNames(detect(BOOK, 0.6, [0.5, 0.2, 0.02, 0.1]))).toEqual([]);
  expect(findNames(detect(BOOK, 0.6, [0.5, 0.2, 0.2, 0.1]))).toEqual([
    'object',
  ]);
});

test('방에 있는 사람은 찾고, 벽의 사진은 뺀다', () => {
  expect(findNames(detect(PERSON, 0.9, [0.3, 0.2, 0.2, 0.7]))).toEqual([
    'other-person',
  ]);
  expect(findNames(detect(PERSON, 0.75, [0.3, 0.1, 0.1, 0.1]))).toEqual([]);
});

test('바닥을 찍을 때는 아래에서 올라오는 자기 다리를 뺀다', () => {
  const legs = detect(PERSON, 0.9, [0.3, 0.5, 0.4, 0.5]);
  const standing = detect(PERSON, 0.9, [0.1, 0.1, 0.3, 0.9]);
  const found = findSurroundingClutter([legs, standing]);

  // 방을 찍을 때는 앉아 있는 다른 사람일 수 있어 빼지 않는다.
  expect(found).toHaveLength(2);
  expect(dropOwnBody(found)).toEqual([
    expect.objectContaining({ box: expect.objectContaining({ y: 0.1 }) }),
  ]);
});

test('화면은 한 장면에 둘 이상 나왔을 때만 찾는다', () => {
  const main = detect(MONITOR, 0.9, [0.1, 0.2, 0.3, 0.3]);
  const same = detect(MONITOR, 0.6, [0.11, 0.21, 0.3, 0.3]);
  const other = detect(MONITOR, 0.8, [0.6, 0.2, 0.3, 0.3]);

  expect(findNames(main)).toEqual([]);
  expect(findNames(main, same)).toEqual([]);
  expect(findNames(main, other)).toEqual(['extra-screen', 'extra-screen']);
});
