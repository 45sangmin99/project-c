import { expect, test } from 'vitest';
import { DOCK, bringToFront, windowBounds, type AppId } from './windows';

test('창을 전환하거나 다시 열어도 같은 앱이 중복되지 않는다', () => {
  const stack: AppId[] = ['orca', 'slack'];
  const next = bringToFront(stack, 'orca');
  expect(next).toEqual(['slack', 'orca']);
  expect(bringToFront(next, 'orca')).toBe(next);
  expect(bringToFront(next, 'vsc')).toEqual(['slack', 'orca', 'vsc']);
  expect(stack).toEqual(['orca', 'slack']);
});

test('창은 바탕화면 안에 배치되고 작업 영역을 벗어나지 않는다', () => {
  for (const width of [520, 721, 960, 1440, 1920]) {
    for (const app of [...DOCK, 'files'] as const) {
      const box = windowBounds(app, { width, height: 620 });
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(620);
    }
  }
});

test('화면 축소 시 창을 작업 영역에 맞추고 확대하면 원래 좌표로 돌아간다', () => {
  const saved = { x: 840, y: 250, width: 600, height: 480 };
  expect(windowBounds('vsc', { width: 800, height: 400 }, saved)).toEqual({
    x: 200,
    y: 0,
    width: 600,
    height: 400,
  });
  expect(windowBounds('vsc', { width: 1500, height: 800 }, saved)).toEqual(
    saved,
  );
});
