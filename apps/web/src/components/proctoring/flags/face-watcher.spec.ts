import { expect, test } from 'vitest';
import { FaceWatcher } from './face-watcher';

/** 1초마다 센 얼굴 수를 넣고, 알릴 장면이 있던 때(초)를 돌려준다. null은 세지 못한 때다. */
function watch(counts: readonly (number | null)[]) {
  const watcher = new FaceWatcher();
  return counts.flatMap((count, second) => {
    const type =
      count === null
        ? null
        : watcher.track({
            takenAt: second * 1000,
            count,
            similarity: null,
            yaw: null,
          });
    return type ? [[second, type]] : [];
  });
}

const repeat = (count: number | null, length: number) =>
  Array.from({ length }, () => count);

test('얼굴이 10초 넘게 없으면 돌아올 때까지 알린다', () => {
  expect(watch([1, ...repeat(0, 10), 1])).toEqual([]);
  expect(watch([1, ...repeat(0, 12), 1, 0])).toEqual([
    [11, 'no-face'],
    [12, 'no-face'],
  ]);
});

test('두 명 이상이 3초 넘게 보이면 알린다', () => {
  expect(watch([1, 2, 2, 2, 1, 2])).toEqual([]);
  expect(watch([1, 2, 3, 2, 2, 1])).toEqual([[4, 'multiple-faces']]);
});

test('한동안 세지 못했으면 앞뒤를 이어서 보지 않는다', () => {
  expect(watch([...repeat(0, 8), ...repeat(null, 5), ...repeat(0, 8)])).toEqual(
    [],
  );
  expect(watch([...repeat(0, 8), null, ...repeat(0, 2)])).toEqual([
    [10, 'no-face'],
  ]);
});

test('시작 전 얼굴 사진과 세 번 이어서 다르게 보이면 비교할 때마다 알린다', () => {
  /** 10초마다 비교한 유사도를 넣고, 알린 순서를 돌려준다. */
  const compare = (
    similarities: readonly (number | null)[],
    everyMs = 10_000,
  ) => {
    const watcher = new FaceWatcher();
    return similarities.flatMap((similarity, index) => {
      const takenAt = index * everyMs;
      return watcher.track({ takenAt, count: 1, similarity, yaw: null }) ===
        'different-face'
        ? [index]
        : [];
    });
  };
  expect(compare([0.1, 0.1, 0.7, 0.1, 0.1])).toEqual([]);
  expect(compare([0.7, 0.1, null, 0.1, 0.1, 0.1, 0.7])).toEqual([4, 5]);
  expect(compare([0.1, 0.1, 0.1], 61_000)).toEqual([]);
});

test('고개가 정면에서 30도 넘게 5초 돌아가 있으면 돌아올 때까지 알린다', () => {
  /** 1초마다 잰 고개의 방향을 넣고, 알릴 장면이 있던 때(초)를 돌려준다. */
  const turn = (yaws: readonly (number | null)[]) => {
    const watcher = new FaceWatcher();
    return yaws.flatMap((yaw, second) =>
      watcher.track({
        takenAt: second * 1000,
        count: 1,
        similarity: null,
        yaw,
      }) === 'head-turned'
        ? [second]
        : [],
    );
  };
  const front = repeat(0, 20);
  expect(turn([...front, ...repeat(45, 5), 0])).toEqual([]);
  expect(turn([...front, ...repeat(-45, 7), 0, -45])).toEqual([25, 26]);
  expect(turn([...front, ...repeat(30, 10)])).toEqual([]);
  // 잠깐 재지 못한 것은 잇고, 오래 재지 못했으면 다시 센다.
  expect(turn([...front, 45, 45, 45, null, 45, 45])).toEqual([25]);
  expect(turn([...front, ...repeat(45, 4), null, null, 45, 45])).toEqual([]);
  // 웹캠이 옆에 있는 사람은 자주 보는 쪽이 정면이다.
  expect(turn(repeat(40, 20))).toEqual([]);
  expect(turn([...repeat(-20, 20), ...repeat(15, 6)])).toEqual([25]);
});
