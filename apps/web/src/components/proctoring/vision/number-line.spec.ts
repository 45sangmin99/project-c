import { expect, test } from 'vitest';
import type { IdCardKind } from '../identity/id-card-layout';
import { findNumberShift } from './number-line';
import { drawNumberCard } from './number-line.fixture';

const CARD = { width: 640, height: 402 };
const KINDS: readonly IdCardKind[] = ['resident', 'driver'];

test.each(KINDS)('%s: 줄이 어긋난 만큼을 찾는다', (kind) => {
  for (const [shiftX, shiftY] of [
    [0, 0],
    [0.04, -0.03],
    [-0.05, 0.05],
  ]) {
    const found = findNumberShift(
      drawNumberCard(CARD, { kind, shiftX, shiftY }),
      kind,
    );

    expect(Math.abs((found?.x ?? Infinity) - shiftX)).toBeLessThan(0.006);
    expect(Math.abs((found?.y ?? Infinity) - shiftY)).toBeLessThan(0.01);
  }
});

test.each(KINDS)('%s: 글자가 없거나 너무 흐리면 찾지 않는다', (kind) => {
  const blank = drawNumberCard(CARD, { kind, shiftY: 2 });
  expect(findNumberShift(blank, kind)).toBeNull();

  const faint = drawNumberCard(CARD, { kind });
  const data = faint.data.map((value) => 226 + (value - 226) * 0.04);
  expect(findNumberShift({ ...faint, data }, kind)).toBeNull();
});

test('줄표가 보이지 않아 숫자를 셀 수 없으면 찾지 않는다', () => {
  // 숫자가 끝없이 이어진 줄. 어디까지가 생년월일인지 알 수 없다.
  const card = drawNumberCard(CARD, { kind: 'resident', shiftY: 2 });
  const { data, width } = card;
  for (let y = 160; y < 181; y++) {
    for (let x = 0; x < width; x++) {
      const inCell = x % 18;
      if (inCell < 12 && (inCell < 3 || inCell > 8 || y < 163 || y > 177)) {
        data.set([45, 45, 45], (y * width + x) * 4);
      }
    }
  }

  expect(findNumberShift(card, 'resident')).toBeNull();
});
