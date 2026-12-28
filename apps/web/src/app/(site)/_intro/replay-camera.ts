import type { App } from './chrome';
import { OVERVIEW_AT, RESULT_AT, STEPS } from './example';

export const DESKTOP = {
  slack: { x: -1, y: -1 },
  files: { x: -1, y: 1 },
  orca: { x: 1, y: -1 },
  vsc: { x: 1, y: 1 },
} as const satisfies Record<App, { x: number; y: number }>;

const PAN = 0.8;
const SHOTS = [STEPS[0], STEPS[1], STEPS[2], STEPS[4]];

export const CAMERA_TIMES = [
  0,
  ...SHOTS.flatMap((step, index) => {
    const next = SHOTS[index + 1];
    return [index === 0 ? 0.65 : step.at, next ? next.at - PAN : OVERVIEW_AT];
  }),
  RESULT_AT,
];

function focusStops(app: App) {
  const stops = SHOTS.flatMap((shot) => (shot.app === app ? [1, 1] : [0, 0]));
  return [0, ...stops, 0];
}

function cameraAxis(axis: 'x' | 'y') {
  const stops = SHOTS.flatMap(({ app }) => {
    const value = DESKTOP[app][axis];
    return [value, value];
  });
  return [stops[0] * 0.72, ...stops, 0];
}

export const CAMERA_STOPS = {
  x: cameraAxis('x'),
  y: cameraAxis('y'),
  slack: focusStops('slack'),
  files: focusStops('files'),
  orca: focusStops('orca'),
  vsc: focusStops('vsc'),
};

export function sceneTime(app: App, time: number): number {
  const index = SHOTS.findIndex((shot) => shot.app === app);
  const enter = SHOTS[index].at - PAN;
  const exit = SHOTS[index + 1]?.at ?? RESULT_AT;
  return Math.min(exit, Math.max(enter, time));
}

export function isEnlarged(app: App, time: number): boolean {
  const index = SHOTS.findIndex((shot) => shot.app === app);
  const next = SHOTS[index + 1];
  const until = next ? next.at - 0.16 : OVERVIEW_AT + 0.25;
  return time >= SHOTS[index].at - PAN + 0.08 && time < until;
}
