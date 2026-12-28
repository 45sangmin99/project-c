import { expect, test } from 'vitest';
import { EDGES, fitWindow, resizeWindow } from './window-resize';

const area = { width: 1000, height: 700 };
const start = { x: 150, y: 100, width: 520, height: 420 };
const minimum = { width: 320, height: 265 };

test.each(EDGES)(
  '%s 방향으로 조절할 때 반대쪽 변과 다른 축을 고정한다',
  (edge) => {
    const box = resizeWindow({
      area,
      start,
      minimum,
      edge,
      delta: { x: 41, y: 32 },
    });
    expect(box.x).toBe(edge.includes('w') ? 191 : 150);
    expect(box.y).toBe(edge.includes('n') ? 132 : 100);
    expect(box.x + box.width).toBe(edge.includes('e') ? 711 : 670);
    expect(box.y + box.height).toBe(edge.includes('s') ? 552 : 520);
  },
);

test.each(EDGES)('%s 방향에서 작업 영역과 최소 크기를 넘지 않는다', (edge) => {
  for (const x of [-2000, 2000]) {
    for (const y of [-2000, 2000]) {
      const box = resizeWindow({ area, start, minimum, edge, delta: { x, y } });
      expect(box.width).toBeGreaterThanOrEqual(minimum.width);
      expect(box.height).toBeGreaterThanOrEqual(minimum.height);
      expect(fitWindow(box, area)).toEqual(box);
    }
  }
});

test('가로 조절 시 낮은 Finder 창의 높이가 바뀌지 않는다', () => {
  const list = { ...start, height: 160 };
  expect(
    resizeWindow({
      area,
      start: list,
      minimum,
      edge: 'w',
      delta: { x: 600, y: 30 },
    }),
  ).toEqual({ ...list, x: 350, width: 320 });
});

test('작업 공간이 줄어도 크기와 위치를 보정하고 원래 크기는 보존한다', () => {
  expect(fitWindow(start, { width: 600, height: 360 })).toEqual({
    x: 80,
    y: 0,
    width: 520,
    height: 360,
  });
  expect(fitWindow(start, area)).toEqual(start);
});
