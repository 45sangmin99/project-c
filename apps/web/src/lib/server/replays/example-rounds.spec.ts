import { afterEach, expect, test, vi } from 'vitest';
import { catalog } from './catalog';
import { exampleRounds } from './example-rounds';
import { previewReplay } from './practice-series';

const item = catalog.find((entry) => entry.id === 'M12')!;
afterEach(() => vi.unstubAllEnvs());

test('개발용 무신사 결과에서 앞 네 회차의 리뷰와 마지막 공개 풀이를 구분한다', () => {
  vi.stubEnv('NODE_ENV', 'development');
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

test('배포 환경에는 연습 회차가 추가되지 않는다', () => {
  vi.stubEnv('NODE_ENV', 'production');
  expect(exampleRounds(item)).toHaveLength(1);
  expect(previewReplay(item.id, '1')).toBeNull();
});
