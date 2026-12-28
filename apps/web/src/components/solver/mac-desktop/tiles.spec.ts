import { expect, test } from 'vitest';
import { DOCK, MIN_WIDTH } from '../windows';
import { tileWindows } from './tiles';

test('아홉 앱의 모든 조합에서 타일이 겹치지 않고 포커스 순서와 무관하다', () => {
  for (const width of [660, 1016, 1166, 1360, 1600]) {
    for (let mask = 0; mask < 2 ** DOCK.length; mask++) {
      const stack = DOCK.filter((_, i) => mask & (1 << i));
      const area = { width, height: 740 };
      const layout = tileWindows(stack, area);
      expect(layout).toEqual(tileWindows([...stack].reverse(), area));
      expect(Object.keys(layout).sort()).toEqual(stack.sort());
      for (const app of ['vsc', 'orca'] as const) {
        const editor = layout[app];
        if (editor) {
          expect(editor.width).toBeGreaterThanOrEqual(502);
        }
      }
      const boxes = Object.values(layout);
      for (const [i, box] of boxes.entries()) {
        expect(box.width).toBeGreaterThanOrEqual(MIN_WIDTH);
        expect(box.x + box.width).toBeLessThanOrEqual(width + 0.01);
        expect(
          boxes
            .slice(0, i)
            .every(
              (other) =>
                other.x + other.width <= box.x ||
                box.x + box.width <= other.x ||
                other.y + other.height <= box.y ||
                box.y + box.height <= other.y,
            ),
        ).toBe(true);
      }
    }
  }
});

test('세 창이면 오른쪽에 Orca, 없으면 편집기를 크게 배치한다', () => {
  const area = { width: 1200, height: 780 };
  expect(tileWindows(['slack', 'orca', 'vsc'], area).orca?.height).toBe(780);
  expect(tileWindows(['files', 'vsc', 'browser'], area).vsc?.height).toBe(780);
});

test('데스크톱에서 아홉 창을 모두 보이고 좁은 영역에서만 아래로 늘어난다', () => {
  for (const width of [724, 1360]) {
    const layout = Object.values(tileWindows(DOCK, { width, height: 742 }));
    const bottom = Math.max(...layout.map((box) => box.y + box.height));
    if (width === 1360) {
      expect(bottom).toBeCloseTo(742);
    } else {
      expect(bottom).toBeGreaterThan(742);
    }
  }
});

test('두 열에 사이드바를 펼칠 수 없는 폭에서는 편집기와 Orca가 각각 한 행을 쓴다', () => {
  const area = { width: 724, height: 870 };
  const tiles = tileWindows(['slack', 'files', 'orca', 'vsc'], area);
  expect(tiles.slack?.y).toBe(tiles.files?.y);
  expect(tiles.orca?.width).toBe(area.width);
  expect(tiles.vsc?.width).toBe(area.width);
  expect(tiles.orca?.y).not.toBe(tiles.vsc?.y);
});
