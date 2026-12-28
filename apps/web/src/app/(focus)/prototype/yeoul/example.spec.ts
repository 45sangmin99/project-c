import { expect, test } from 'vitest';
import {
  RESULT_AT,
  SAMPLE_SCORE,
  STEPS,
  seekStep,
  exampleFrame,
  rewindDuration,
} from './example';

test('예시 결과는 실제 채점 기준으로 50점이다', () => {
  expect(SAMPLE_SCORE).toBe(50);
});

test('제출하기 전에는 점수를 공개하지 않고, 제출하면 시간 제한 없이 결과를 유지한다', () => {
  expect(exampleFrame(RESULT_AT - 0.01).result).toBe(false);
  expect(exampleFrame(RESULT_AT).result).toBe(true);
  expect(exampleFrame(RESULT_AT + 90)).toEqual(exampleFrame(RESULT_AT));
});

test('내 풀이로 돌아갈 때 수정본, 두 질문, 파일, Slack 순으로 되감는다', () => {
  const order = new Set<string>();
  for (let i = 100; i >= 0; i--) {
    order.add(exampleFrame((RESULT_AT * i) / 100).step.title);
  }
  expect([...order]).toEqual([
    '제출 결과',
    '공지문 수정',
    '초안 다듬기',
    '첫 질문 보내기',
    '자료 확인',
    '업무 요청 확인',
  ]);
});

test('일찍 돌아가면 되감기도 짧아지고 동작 줄이기에서는 즉시 돌아간다', () => {
  expect(rewindDuration(RESULT_AT, false)).toBeCloseTo(1.15);
  expect(rewindDuration(2, false)).toBeLessThan(
    rewindDuration(RESULT_AT, false),
  );
  expect(rewindDuration(0, false)).toBe(0);
  expect(rewindDuration(RESULT_AT, true)).toBe(0);
});

test('방향키는 Orca의 두 질문을 따로 방문하며 처음과 끝을 넘지 않는다', () => {
  let time = 0;
  expect(seekStep({ time, direction: -1, paused: false })).toBe(0);
  for (const step of STEPS.slice(1)) {
    time = seekStep({ time, direction: 1, paused: false });
    expect(time).toBe(step.at);
  }
  expect(seekStep({ time, direction: 1, paused: true })).toBe(RESULT_AT);
});

test('멈춘 채 뒤로 이동하면 각 단계의 내용을 읽을 수 있는 시점에 멈춘다', () => {
  let time: number = RESULT_AT;
  for (const step of STEPS.slice(0, -1).reverse()) {
    time = seekStep({ time, direction: -1, paused: true });
    expect(exampleFrame(time).step).toBe(step);
    expect(time).toBeGreaterThan(step.at);
    const forward = seekStep({ time, direction: 1, paused: true });
    expect(seekStep({ time: forward, direction: -1, paused: true })).toBe(time);
  }
});
