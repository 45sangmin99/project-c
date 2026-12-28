import { expect, test } from 'vitest';
import {
  getDropEdge,
  getSplitLimits,
  isReversed,
  isStacked,
  oppositeEdge,
} from './split';

const SURFACE = { left: 240, top: 56, width: 800, height: 600 };

test('작업 영역 기준으로 놓은 방향을 정하고 바깥에서 놓으면 취소한다', () => {
  const drop = (clientX: number, clientY: number) =>
    getDropEdge({ clientX, clientY }, SURFACE, false);
  expect(drop(260, 356)).toBe('left');
  expect(drop(990, 356)).toBe('right');
  expect(drop(640, 75)).toBe('top');
  expect(drop(640, 630)).toBe('bottom');
  expect(drop(165, 356)).toBeNull();
  expect(drop(500, 20)).toBeNull();
  expect(drop(640, 660)).toBeNull();
  expect(drop(1060, 100)).toBeNull();
});

test('모바일의 드롭 안내는 좌우 가장자리에서도 상하로만 나뉜다', () => {
  expect(getDropEdge({ clientX: 250, clientY: 325 }, SURFACE, true)).toBe(
    'top',
  );
  expect(getDropEdge({ clientX: 980, clientY: 410 }, SURFACE, true)).toBe(
    'bottom',
  );
});

test('창 위치를 바꾸면 분할 축을 유지하고 크기 조절 방향만 반대로 바뀐다', () => {
  for (const edge of ['left', 'right', 'bottom', 'top'] as const) {
    const other = oppositeEdge(edge);
    expect(isStacked(other)).toBe(isStacked(edge));
    expect(isReversed(other)).not.toBe(isReversed(edge));
    expect(oppositeEdge(other)).toBe(edge);
  }
});

test('두 창에 최소 너비를 확보할 수 없을 때 균등하게 나눈다', () => {
  expect(getSplitLimits(0)).toEqual({ min: 50, max: 50 });
  expect(getSplitLimits(400)).toEqual({ min: 50, max: 50 });
  expect(getSplitLimits(600)).toEqual({ min: 35, max: 65 });
  expect(getSplitLimits(1200)).toEqual({ min: 25, max: 75 });
});
