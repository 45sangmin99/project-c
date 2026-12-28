import { clamp, mix } from 'motion';
import { SCREEN } from '../../(focus)/prototype/yeoul/spinx-scene';

export const ANTICIPATION = 0.36;
const COMPRESSION = 0.16;
export const CURL_DURATION = 0.56;
export const MONITOR_HANDOFF = [0.6, 0.66];
export const HANDOFF = [CURL_DURATION, CURL_DURATION + 0.055];
export const SCENES = ['webcam', 'slack', 'orca', 'chart'] as const;
export type Scene = (typeof SCENES)[number];
type Direction = 'intro' | 'down' | 'up';

export interface Anchor {
  readonly scene: Scene;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

export interface Stage {
  readonly top: number;
  readonly anchors: readonly Anchor[];
  readonly width: number;
  readonly height: number;
}

export interface Flight {
  readonly top: number;
  readonly anchor: Anchor;
  readonly direction: Direction;
  readonly duration: number;
  readonly startX: number;
  readonly startY: number;
  readonly landingY: number;
  readonly apex: number;
  readonly size: number;
  readonly facing: number;
}

export function keepPortrait(
  stage: Stage,
  scene: Scene,
  scroll: number,
  previousScroll = scroll,
): boolean {
  const anchor = stage.anchors[SCENES.indexOf(scene)];
  if (
    Math.abs(anchor.y - scroll - stage.height / 2) <
    Math.abs(anchor.y - previousScroll - stage.height / 2)
  ) {
    return false;
  }
  const y = anchor.y - scroll;
  if (scene === 'webcam') {
    return y > 0 && y - stage.anchors[1].width * 1.45 < stage.height;
  }
  const radius = anchor.width / 2;
  return y + radius > 0 && y - radius < stage.height;
}

export function sceneAt(stage: Stage, scroll: number, current: number): number {
  const { anchors, height } = stage;
  if (anchors[anchors.length - 1].y <= scroll) {
    return anchors.length;
  }
  let index = current;
  while (index < anchors.length - 1) {
    const next = anchors[index + 1];
    const line = next.scene === 'orca' ? 0.62 : 0.68;
    if (next.y - scroll > height * line) {
      break;
    }
    index++;
  }
  while (index > 0) {
    const previous = anchors[index - 1];
    const line =
      previous.scene === 'webcam'
        ? Math.max(height * 0.25, anchors[1].width * 2.6)
        : height * 0.31;
    if (scroll > 0 && previous.y - scroll < line) {
      break;
    }
    index--;
  }
  return index;
}

export function planFlight(
  stage: Stage,
  index: number,
  direction: Direction,
  scroll: number,
): Flight {
  const anchor = stage.anchors[index];
  const { width, height, top } = stage;
  const size = stage.anchors[1].width * 1.45;
  const landingY = anchor.y - scroll;
  const facing = anchor.x < width / 2 - 1 ? -1 : 1;
  if (direction === 'intro') {
    const reach = Math.min(anchor.width * 0.31, height * 0.23);
    return {
      top,
      anchor,
      direction,
      size,
      facing: 1,
      duration: 0.8,
      startX: anchor.x - reach,
      startY: landingY,
      landingY,
      apex: landingY - reach * 0.37,
    };
  }
  const rising = direction === 'up';
  const reach = rising
    ? Math.min(width * 0.38, height * 0.48)
    : Math.min(width * 0.56, height * (anchor.scene === 'orca' ? 0.9 : 0.66));
  const startX = anchor.x - facing * reach;
  const startY = rising ? height + size * 1.6 : -size * 0.55;
  const apex = rising
    ? landingY -
      Math.min(height * 0.145, Math.max(height * 0.045, landingY - size * 1.93))
    : Math.min(startY, landingY) - size * 0.35;
  const distance = Math.sqrt(startY - apex) + Math.sqrt(landingY - apex);
  const duration = clamp(
    anchor.scene === 'orca' ? 0.68 : 0.52,
    0.94,
    Math.max(distance / Math.sqrt(height * 2.65), reach / (height * 1.13)),
  );
  return {
    top,
    anchor,
    direction,
    size,
    facing,
    duration,
    startX,
    startY,
    landingY,
    apex,
  };
}

export function heightAt(flight: Flight, t: number): number {
  const { startY, landingY, apex, direction } = flight;
  const initial = Math.sqrt(startY - apex);
  const offset = mix(
    direction === 'down' ? initial : -initial,
    Math.sqrt(landingY - apex),
    t,
  );
  return apex + offset * offset;
}

function smooth(t: number): number {
  const value = clamp(0, 1, t);
  return value * value * (3 - 2 * value);
}

export function poseFrame(flight: Flight, time: number): number {
  if (time >= 0) {
    if (time <= COMPRESSION) {
      return 31 + (5 * time) / COMPRESSION;
    }
    const settle =
      flight.anchor.scene === 'webcam' ? MONITOR_HANDOFF[0] : CURL_DURATION;
    return 36 + 12 * clamp(0, 1, (time - COMPRESSION) / (settle - COMPRESSION));
  }
  const t = 1 + time / flight.duration;
  if (t < 0) {
    return (
      1 +
      12 * clamp(0, 1, (time + flight.duration + ANTICIPATION) / ANTICIPATION)
    );
  }
  if (flight.direction === 'down') {
    return 18 + 13 * t;
  }
  const rise = Math.sqrt(flight.startY - flight.apex);
  const fall = Math.sqrt(flight.landingY - flight.apex);
  const apex = Math.min(0.66, rise / (rise + fall));
  const lift = 13 + (5 * t) / apex;
  const dive = 18 + (13 * (t - apex)) / (1 - apex);
  return mix(lift, dive, smooth((t - apex + 0.09) / 0.18));
}

export function monitorPress(time: number): number {
  return 0.013 * smooth(time / 0.09) * (1 - smooth((time - 0.09) / 0.27));
}

export function flightTransform(
  flight: Flight,
  time: number,
  scroll: number,
): string {
  const { anchor, size, duration, facing, landingY, direction } = flight;
  const t = clamp(0, 1, 1 + time / duration);
  const onMonitor = anchor.scene === 'webcam';
  const fold = onMonitor
    ? 0
    : smooth((time - COMPRESSION) / (CURL_DURATION - COMPRESSION));
  const contact = smooth((t - 0.74) / 0.26);
  const portrait =
    anchor.scene === 'chart' ? (anchor.width * 0.38) / 224 : anchor.width / 88;
  const depth = direction === 'intro' ? 1 : 1 + 0.06 * Math.sin(Math.PI * t);
  const targetShift = anchor.y - scroll - landingY;
  const clearance =
    direction === 'up' ? clamp(0.63, 1, (landingY - 5) / (size * 2.55)) : 1;
  const sizeFactor = mix(
    depth,
    clearance,
    smooth((t - 0.56) / 0.27) * (1 - smooth(time / COMPRESSION)),
  );
  const scale = mix((size * sizeFactor) / 106, portrait, fold);
  const x = mix(flight.startX, anchor.x, t);
  const feet = onMonitor
    ? monitorPress(time) * anchor.width * (SCREEN.height / SCREEN.width)
    : mix(Math.min(anchor.width * 0.48, size * 0.38), 66 * portrait, fold) *
      contact;
  const y =
    (time >= 0
      ? anchor.y - flight.top
      : heightAt(flight, t) + targetShift * smooth(t)) + feet;
  const angle = direction === 'up' ? -42 * facing * (1 - smooth(t / 0.6)) : 0;
  return `translate(${x}px,${y}px) rotate(${angle}deg) scale(${scale * facing},${scale}) translate(-45px,-106px)`;
}
