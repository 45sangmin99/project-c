import { expect, test } from 'vitest';
import { describeScene, formatLength } from './scene-text';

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
    }),
  ).toBe('8초 동안 휴대폰 영상이 없습니다.');
});
