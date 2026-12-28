import { expect, test } from 'vitest';
import { FADE_MS, phraseOpacity, planMessage } from './message-timing';
import { EXAMPLE_TURNS, STEPS } from './example';
import { SLACK_REPLY } from './task';

test('띄어쓰기와 개행, 조합 문자를 보존하고 어절 사이에서 나눈다', () => {
  const text =
    '  7월 8일  오전 2시부터 4시까지\r\n결제 및 환불을 잠시 중단합니다.\n\n';
  const { phrases } = planMessage(text);
  expect(phrases.map((part) => part.text).join('')).toBe(text);
  for (const part of phrases.slice(0, -1)) {
    expect(part.text).toMatch(/\s$/);
  }
  const emoji = '👩🏽‍💻';
  const longWord = planMessage(emoji.repeat(30));
  for (const part of longWord.phrases) {
    expect(part.text.split(emoji).join('')).toBe('');
  }
});

test('이전 구절이 선명해지는 동안 다음 구절을 열고 문장과 문단 사이에 여유를 둔다', () => {
  const start = (separator: string) =>
    planMessage('여울페이 정기 점검' + separator + '오늘은 점검이 있습니다.')
      .phrases[1].at;
  expect(start(' ')).toBeLessThan(start(', '));
  expect(start(', ')).toBeLessThan(start('. '));
  expect(start('. ')).toBeLessThan(start('\n\n'));
  const { phrases, duration } = planMessage(SLACK_REPLY);
  expect(phrases.length).toBeGreaterThan(1);
  const next = phrases[1].at;
  expect(next).toBeLessThan(FADE_MS);
  expect(phraseOpacity(next, 0)).toBeGreaterThan(0);
  expect(phraseOpacity(next, next)).toBe(0);
  expect(phraseOpacity(duration, phrases.at(-1)?.at ?? 0)).toBe(1);
});

test('긴 자료나 짧은 문장이 반복돼도 표시 시간과 구절 수가 폭증하지 않는다', () => {
  for (const text of ['가'.repeat(4000), '끝.\n'.repeat(1300)]) {
    const { duration, phrases } = planMessage(text);
    expect(duration).toBeLessThan(3000);
    expect(phrases.length).toBeLessThanOrEqual(120);
    expect(phrases.map((part) => part.text).join('')).toBe(text);
  }
});

test('예시를 멈춰 읽는 시점에는 받은 답변이 전부 보인다', () => {
  const messages = [
    { step: STEPS[0], start: 3.35, text: SLACK_REPLY },
    { step: STEPS[2], start: 3.15, text: EXAMPLE_TURNS[0].answer },
    { step: STEPS[3], start: 2.6, text: EXAMPLE_TURNS[1].answer },
  ];
  for (const { step, start, text } of messages) {
    const available = (step.reviewAt - step.at - start) * 1000;
    expect(planMessage(text).duration).toBeLessThan(available);
  }
});

test('80자 안팎의 두 문장 답변은 약 1.5초에 걸쳐 선명해진다', () => {
  const { duration, phrases } = planMessage(EXAMPLE_TURNS[0].answer);
  expect(duration).toBeGreaterThan(1350);
  expect(duration).toBeLessThan(1650);
  expect(phrases[0].at).toBe(0);
  for (let i = 1; i < phrases.length; i++) {
    const gap = phrases[i].at - phrases[i - 1].at;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(FADE_MS);
  }
});
