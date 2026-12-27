import { expect, test } from 'vitest';
import { drawCard, type Drawing } from './card.fixture';
import { findCardOutline, measureMovement } from './card-outline';

const WIDE = { width: 400, height: 280 };

test.each<[string, Partial<Drawing>]>([
  ['반듯한 카드', {}],
  ['5도 기울어진 카드', { angle: 5 }],
  ['틀에서 벗어나고 작은 카드', { shiftX: 0.04, shiftY: -0.04, scale: 0.94 }],
  ['어두운 카드', { card: [40, 44, 60], ground: [225, 222, 214] }],
  [
    '밝기는 비슷하고 색만 다른 카드',
    { card: [200, 200, 160], ground: [160, 210, 210] },
  ],
])('%s의 네 꼭짓점을 찾는다', (_, drawing) => {
  const { image, corners } = drawCard({ ...WIDE, ...drawing });

  const outline = findCardOutline(image);

  expect(outline).not.toBeNull();
  expect(outline && measureMovement(outline, corners)).toBeLessThan(0.015);
});

test('카드가 없거나 바탕과 구별되지 않으면 찾지 않는다', () => {
  const same = drawCard({
    ...WIDE,
    card: [200, 200, 200],
    ground: [203, 203, 203],
  });

  expect(findCardOutline(same.image)).toBeNull();
});

test('신분증과 비율이 다르면 찾지 않는다', () => {
  const { image } = drawCard({ ...WIDE, stretch: 0.86 });

  expect(findCardOutline(image)).toBeNull();
});

test('카드로 볼 만한 선이 둘씩 있으면 잘못 고르지 않도록 찾지 않는다', () => {
  // 색이 다른 큰 판 위에 비율이 같은 카드를 올렸다.
  const { image } = drawCard({ ...WIDE, scale: 0.9, plate: 1.08 });

  expect(findCardOutline(image)).toBeNull();
});
