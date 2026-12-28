import { expect, test } from 'vitest';
import { RESULT_AT, STEPS, seekStep, exampleFrame } from './example';

test('모든 작업이 끝난 뒤에만 전체 화면을 보여준다', () => {
  expect(exampleFrame(RESULT_AT - 0.01).result).toBe(false);
  expect(exampleFrame(RESULT_AT).result).toBe(true);
  expect(exampleFrame(RESULT_AT + 90)).toEqual(exampleFrame(RESULT_AT));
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
