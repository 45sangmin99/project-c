import { describe, expect, it } from 'vitest';
import {
  compression,
  edgeBlur,
  ENTRY,
  frameOffset,
  frameScale,
  IMPACT,
  lockScale,
  TURN,
  DURATION,
  wallpaperScaleY,
  frameScene,
  WEBCAM,
  jumpY,
  LANDING,
  TAKEOFF,
  monitorRise,
  SCREEN,
} from './spinx-scene';

describe.each([
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
  [844, 390],
  [2560, 1080],
])('Spinx 온보딩 %i × %i', (width, height) => {
  const scene = frameScene(width, height);
  it('모니터가 원본 비율로 가운데 정렬되고 받침대까지 들어온다', () => {
    const unit = (scene.displayWidth * scene.scale) / SCREEN.width;
    expect(scene.displayHeight * scene.scale).toBeCloseTo(SCREEN.height * unit);
    const top = scene.offset - 102 * unit;
    const bottom = scene.offset + 162 * unit;
    expect(top).toBeCloseTo(-bottom);
    expect(bottom).toBeLessThan(height / 2);
    expect(316 * unit).toBeLessThan(width);
  });

  it('고양이가 한 번 도약한 뒤 안착한 모니터의 웹캠에 닿는다', () => {
    expect(monitorRise(LANDING)).toBe(1);
    const unit = (scene.displayHeight * scene.scale) / SCREEN.height;
    const webcam = scene.offset + (WEBCAM.y - 160.5) * unit;
    expect(jumpY(scene, TAKEOFF)).toBeCloseTo((scene.logo * 50) / 394);
    expect(jumpY(scene, LANDING)).toBeCloseTo(webcam);
    const path = Array.from({ length: 101 }, (_, i) =>
      jumpY(scene, TAKEOFF + ((LANDING - TAKEOFF) * i) / 100),
    );
    const peak = Math.min(...path);
    expect(peak).toBeLessThan(webcam);
    expect(peak - scene.logo * 0.18).toBeGreaterThan(-height / 2);
    const turn = path.indexOf(peak);
    for (let i = 1; i <= 100; i++) {
      expect(path[i] < path[i - 1]).toBe(i <= turn);
    }
  });

  it('착지할 때 받침대는 바닥에 고정되고 반동은 뒤로 물러나며 잦아든다', () => {
    expect(compression(LANDING)).toBe(0);
    expect(compression(IMPACT)).toBeGreaterThan(0);
    const floor = scene.offset + scene.foot;
    expect(
      frameOffset(IMPACT, scene) + scene.foot * (1 - compression(IMPACT)),
    ).toBeCloseTo(floor);
    for (let t = LANDING; t <= IMPACT; t += 0.005) {
      const webcam =
        frameOffset(t, scene) +
        (scene.webcamY - scene.offset) * (1 - compression(t));
      expect(jumpY(scene, t)).toBeCloseTo(webcam);
    }
    expect(compression(LANDING + 0.25)).toBeLessThan(0);
    expect(compression(TURN)).toBe(0);
    expect(frameScale(IMPACT, scene)).toBeCloseTo(scene.scale);
    expect(frameScale(IMPACT + 0.1, scene)).toBeLessThan(scene.scale);
    expect(frameScale(TURN, scene)).toBeLessThan(
      frameScale(IMPACT + 0.1, scene),
    );
    expect(frameScale(TURN, scene)).toBeGreaterThan(scene.scale * 0.9);
  });

  it('테두리가 시야를 벗어난 뒤 잠금 화면이 감속해 원래 크기에 도달한다', () => {
    expect(lockScale(TURN, scene)).toBeCloseTo(frameScale(TURN, scene));
    for (let t = TURN; t < DURATION; t += 0.01) {
      expect(frameScale(t, scene)).toBeLessThanOrEqual(
        frameScale(t + 0.01, scene),
      );
      expect(lockScale(t, scene)).toBeLessThanOrEqual(
        lockScale(t + 0.01, scene),
      );
      expect(lockScale(t, scene)).toBeLessThanOrEqual(frameScale(t, scene));
    }
    expect(frameScale(ENTRY, scene)).toBe(1);
    expect(frameOffset(ENTRY, scene)).toBe(0);
    expect(lockScale(ENTRY, scene)).toBeLessThan(1);
    expect(lockScale(DURATION, scene)).toBe(1);
    expect(1 - lockScale(DURATION - 0.05, scene)).toBeLessThan(0.003);
  });

  it('확대하는 동안 배경이 표시 영역을 채우고 원래 높이에서 멈춘다', () => {
    expect(wallpaperScaleY(scene, scene.scale, scene.offset)).toBe(1);
    for (let t = TURN; t <= DURATION; t += 0.02) {
      const scale = frameScale(t, scene);
      const offset = frameOffset(t, scene);
      const panel = scene.displayHeight * scale;
      const visible = Math.min(panel, height + 2 * Math.abs(offset));
      expect(panel * wallpaperScaleY(scene, scale, offset)).toBeCloseTo(
        visible,
      );
    }
    expect(scene.displayHeight * wallpaperScaleY(scene, 1, 0)).toBeCloseTo(
      height,
    );
  });
});

it('가장자리 흐림은 진입할 때만 속도에 맞춰 나타났다가 사라진다', () => {
  expect(edgeBlur(LANDING)).toBe(0);
  expect(edgeBlur(TURN)).toBe(0);
  const fastest = edgeBlur(TURN + (ENTRY - TURN) * 0.6);
  expect(fastest).toBeGreaterThan(0.8);
  expect(edgeBlur(TURN + 0.1)).toBeLessThan(fastest);
  expect(edgeBlur(ENTRY - 0.1)).toBeLessThan(fastest);
  expect(edgeBlur(ENTRY)).toBe(0);
  expect(edgeBlur(DURATION)).toBe(0);
});
