import { deskItemSchema } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { deskClasses, deskTexts } from './desk-objects.js';

test('치울 물건마다 D-FINE의 번호와 SigLIP2의 문구가 있다', () => {
  const items = deskItemSchema.options.toSorted();

  expect(deskClasses.map(({ name }) => name).toSorted()).toEqual(items);
  const named = deskTexts.flatMap(({ name }) => name ?? []);
  expect([...new Set(named)].toSorted()).toEqual(items);
  expect(named).toHaveLength(16);
  expect(deskTexts).toHaveLength(16 + 35);
});

test('계산해 둔 문구의 값은 길이가 1인 벡터다', () => {
  for (const { vector } of deskTexts) {
    expect(vector).toHaveLength(768);
    expect(Math.hypot(...vector)).toBeCloseTo(1, 5);
  }
});
