import { expect, test } from 'vitest';
import { catalog } from './catalog';
import { exampleRounds } from './example-rounds';
import { previewReplay } from './practice-series';

const item = catalog.find((entry) => entry.id === 'M12')!;

test('회원 공통 무신사 결과에서 앞 네 회차의 리뷰와 마지막 공개 풀이를 구분한다', () => {
  const rounds = exampleRounds(item);
  expect(rounds.map((entry) => entry.round)).toEqual([1, 2, 3, 4, 5]);
  for (const entry of rounds.slice(0, 4)) {
    const round = new URL(entry.href, 'http://localhost').searchParams.get(
      'round',
    );
    expect(round).toBe(String(entry.round));
    expect(previewReplay(item.id, String(round))?.scores).toMatchObject(
      entry.scores,
    );
  }
  expect(rounds[4].href).toBe('/problems/musinsa/review?case=M12');
  expect(previewReplay(item.id, '5')).toBeNull();
  expect(previewReplay('other', '1')).toBeNull();
});

test('무신사 외의 풀이에는 별도 회차를 추가하지 않는다', () => {
  const other = { ...item, id: 'other' };
  expect(exampleRounds(other)).toHaveLength(1);
  expect(previewReplay(other.id, '1')).toBeNull();
});
