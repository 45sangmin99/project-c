import { cubicBezier, easeInOut, transform } from 'motion';

export const DURATION = 4;
export const TAKEOFF = 1.34;
export const LANDING = 2.2;
export const WEBCAM = { x: 180, y: 61 };
export const SCREEN = { x: 27, y: 63.5, width: 306, height: 194 };
const DISPLAY_RATIO = SCREEN.width / SCREEN.height;
const CENTER_Y = SCREEN.y + SCREEN.height / 2;

export const IMPACT = LANDING + 0.094;
export const TURN = LANDING + 0.63;
export const ENTRY = DURATION - 0.45;

export const compression = transform(
  [LANDING, IMPACT, LANDING + 0.25, LANDING + 0.46],
  [0, 0.019, -0.004, 0],
  { ease: [cubicBezier(0.2, 0.65, 0.4, 1), easeInOut, easeInOut] },
);
const pullBack = transform([IMPACT, TURN], [1, 0.912], {
  ease: cubicBezier(0.31, 0, 0.26, 1),
});
const approach = transform([TURN, ENTRY], [0, 1], {
  ease: cubicBezier(0.71, 0, 0.49, 1),
});
const settle = transform([TURN, DURATION], [0, 1], {
  ease: cubicBezier(0.55, 0, 0.15, 1),
});

export function edgeBlur(time: number): number {
  if (time <= TURN || time >= ENTRY) {
    return 0;
  }
  const shutter = 1 / 120;
  return Math.min(
    1,
    (approach(time + shutter) - approach(time - shutter)) * 16,
  );
}

export const monitorRise = transform([1.37, 2.04, LANDING], [0, 1.014, 1], {
  ease: [cubicBezier(0.53, 0, 0.4, 1), easeInOut],
});

export function frameScale(time: number, scene: Scene): number {
  return Math.pow(scene.scale * pullBack(time), 1 - approach(time));
}

export function lockScale(time: number, scene: Scene): number {
  return Math.pow(scene.scale * pullBack(time), 1 - settle(time));
}

export function frameOffset(time: number, scene: Scene): number {
  const focus = scene.offset * pullBack(time) * (1 - approach(time));
  return (
    focus +
    scene.foot * compression(time) +
    scene.rise * (1 - monitorRise(time))
  );
}

export type Scene = ReturnType<typeof frameScene>;

export function frameScene(width: number, height: number) {
  const displayWidth = Math.max(width, height * DISPLAY_RATIO);
  const displayHeight = displayWidth / DISPLAY_RATIO;
  const monitor = Math.min(width * 0.83, height * 0.81);
  const logo = Math.min(width * 0.62, height * 0.43);
  const unit = monitor / SCREEN.width;
  const offset = (CENTER_Y - (58.5 + 322.5) / 2) * unit;
  const webcamY = offset + (WEBCAM.y - CENTER_Y) * unit;
  const jumpHeight = Math.min(height * 0.076, logo * 0.45);
  return {
    height,
    displayWidth,
    displayHeight,
    logo,
    webcamY,
    jumpHeight,
    offset,
    foot: (322.5 - CENTER_Y) * unit,
    scale: monitor / displayWidth,
    rise: monitor * 0.95,
  };
}

export function jumpY(scene: Scene, time: number): number {
  if (time >= LANDING) {
    const height = scene.foot + scene.offset - scene.webcamY;
    return scene.webcamY + height * compression(time);
  }
  const progress = Math.max(0, (time - TAKEOFF) / (LANDING - TAKEOFF));
  const start = scene.logo * (50 / 394);
  const apex = scene.webcamY - scene.jumpHeight;
  const ascent = Math.sqrt(start - apex);
  const descent = Math.sqrt(scene.jumpHeight);
  return apex + (ascent - (ascent + descent) * progress) ** 2;
}

export function wallpaperScaleY(
  scene: Scene,
  scale: number,
  offset: number,
): number {
  const visibleHeight = scene.height + 2 * Math.abs(offset);
  return Math.min(1, visibleHeight / (scale * scene.displayHeight));
}
