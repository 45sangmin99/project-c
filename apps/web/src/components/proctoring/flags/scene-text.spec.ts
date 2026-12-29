import { expect, test } from 'vitest';
import { describeScene, formatLength, getSceneName } from './scene-text';

test('길이를 분과 초로 적는다', () => {
  expect(formatLength(4200)).toBe('4초');
  expect(formatLength(60_000)).toBe('1분');
  expect(formatLength(65_000)).toBe('1분 5초');
  expect(formatLength(0)).toBe('1초');
});

test('두 명 이상은 사람이 아닐 수 있다고 알린다', () => {
  expect(
    describeScene({
      type: 'multiple-faces',
      channel: null,
      startMs: 0,
      endMs: 5000,
      repeats: null,
    }),
  ).toContain('사진이나 화면일 수 있습니다');
});

test('다른 얼굴은 각도나 조명 때문일 수 있다고 알린다', () => {
  expect(
    describeScene({
      type: 'different-face',
      channel: null,
      startMs: 0,
      endMs: 30_000,
      repeats: null,
    }),
  ).toContain('각도나 조명 때문일 수 있습니다');
});

test('어느 영상이 끊겼는지 적는다', () => {
  expect(
    describeScene({
      type: 'recording-gap',
      channel: 'phone',
      startMs: 1000,
      endMs: 9000,
      repeats: null,
    }),
  ).toBe('8초 동안 휴대폰 영상이 없습니다.');
});

test('되풀이한 장면은 몇 번이고 모두 얼마인지 적는다', () => {
  const scene = {
    type: 'window-left',
    channel: null,
    startMs: 0,
    endMs: 242_000,
    repeats: [0, 60_000, 240_000].map((startMs) => ({
      startMs,
      endMs: startMs + 2000,
    })),
  } as const;
  expect(getSceneName(scene)).toBe('창 이탈 반복');
  expect(getSceneName({ ...scene, repeats: null })).toBe('창 이탈');
  expect(describeScene(scene)).toBe(
    '4분 2초 사이에 짧게 3번, 모두 6초 동안 작업 화면을 벗어났습니다.',
  );
});
