import { expect, test } from 'vitest';
import { OVERVIEW_AT, RESULT_AT, STEPS } from './example';
import {
  CAMERA_STOPS,
  CAMERA_TIMES,
  DESKTOP,
  isEnlarged,
  sceneTime,
} from './replay-camera';

test('카메라가 네 앱의 자리를 순서대로 방문하고 두 질문 사이에는 정지한다', () => {
  expect(CAMERA_TIMES).toEqual(
    [...new Set(CAMERA_TIMES)].sort((a, b) => a - b),
  );
  for (const stops of Object.values(CAMERA_STOPS)) {
    expect(stops).toHaveLength(CAMERA_TIMES.length);
  }
  for (const step of STEPS.slice(0, -1)) {
    const index = CAMERA_TIMES.findLastIndex((time) => time <= step.reviewAt);
    for (const frame of [index, index + 1]) {
      expect(CAMERA_STOPS.x[frame]).toBe(DESKTOP[step.app].x);
      expect(CAMERA_STOPS.y[frame]).toBe(DESKTOP[step.app].y);
      expect(CAMERA_STOPS[step.app][frame]).toBe(1);
    }
    expect(isEnlarged(step.app, step.reviewAt)).toBe(true);
  }
});

test('공지문 제출 후 전체 화면에서는 모든 창의 확대가 풀리고 카메라가 원점에 온다', () => {
  expect(CAMERA_TIMES.slice(-2)).toEqual([OVERVIEW_AT, RESULT_AT]);
  for (const stops of Object.values(CAMERA_STOPS)) {
    expect(stops.at(-1)).toBe(0);
  }
  for (const step of STEPS) {
    expect(isEnlarged(step.app, RESULT_AT)).toBe(false);
  }
});

test('예시 창의 시계는 해당 장면과 전환 도중에만 갱신되고 역재생에도 같은 상태를 보여 준다', () => {
  for (const step of STEPS.slice(0, -1)) {
    const time = step.reviewAt;
    for (const app of ['slack', 'files', 'orca', 'vsc'] as const) {
      if (app === step.app) {
        expect(sceneTime(app, time)).toBe(time);
      } else {
        expect(sceneTime(app, time + 0.1)).toBe(sceneTime(app, time));
      }
    }
  }
  for (let tick = RESULT_AT * 30; tick >= 0; tick--) {
    const time = tick / 30;
    for (const app of ['slack', 'files', 'orca', 'vsc'] as const) {
      expect(isEnlarged(app, sceneTime(app, time))).toBe(isEnlarged(app, time));
    }
  }
  expect(sceneTime('orca', RESULT_AT)).toBe(STEPS[4].at);
  expect(sceneTime('orca', 0)).toBeLessThan(STEPS[2].at - 0.06);
});
