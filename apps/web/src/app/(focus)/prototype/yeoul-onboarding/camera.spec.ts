import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { DISPLAY, DURATION, pose, projectScreen } from './camera';

describe.each([
  [390, 844],
  [820, 1180],
  [1440, 900],
  [844, 390],
])('여울 %i × %i', (width, height) => {
  const camera = new PerspectiveCamera(60, 1, 0.045, 22);
  it('걷기, 착석, 확대 중 네 모서리가 실제 표시 면과 겹친다', () => {
    const unit = Math.min(DISPLAY.width / width, DISPLAY.height / height);
    for (const time of [0, 1.8, 3.4, 5.5, 6.8, 8.4, 9.9]) {
      pose(camera, time, width / height);
      const matrix = projectScreen(camera, width, height);
      for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
          const dx = (x * DISPLAY.width) / 2;
          const dy = (y * DISPLAY.height) / 2;
          const actual = new Vector3(dx / unit, -dy / unit, 0).applyMatrix4(
            matrix,
          );
          const target = new Vector3(DISPLAY.x, DISPLAY.y + dy, dx).project(
            camera,
          );
          expect(actual.x).toBeCloseTo((target.x * width) / 2, 6);
          expect(actual.y).toBeCloseTo((-target.y * height) / 2, 6);
        }
      }
    }
  });
  it('등받이 옆을 지난 뒤 키보드와 모니터 순으로 시선이 옮겨간다', () => {
    const aspect = width / height;
    pose(camera, 5.8, aspect);
    // 의자를 당긴 뒤 등받이 중심의 바닥 좌표는 (0.42, 0.05)다.
    expect(camera.position.z).toBeGreaterThan(0.42);
    pose(camera, 6.12, aspect);
    const keys = new Vector3(DISPLAY.x - 0.33, 0.755, 0).project(camera);
    expect(Math.abs(keys.x)).toBeLessThan(0.35);
    expect(Math.abs(keys.y)).toBeLessThan(0.35);
    pose(camera, 7.49, aspect);
    const center = new Vector3(DISPLAY.x, DISPLAY.y, 0).project(camera);
    expect(Math.abs(center.x)).toBeLessThan(0.001);
    expect(Math.abs(center.y)).toBeLessThan(0.001);
  });
  it('의자를 잡는 순간부터 이름 입력창 하단이 프레임 안에 머문다', () => {
    for (let i = 46; i <= 100; i++) {
      pose(camera, i / 10, width / height);
      // 잠금화면은 뷰포트 아래쪽 8%를 비워 둔다. 투영 원점은 화면 중앙이다.
      const p = new Vector3(0, height * 0.42, 0).applyMatrix4(
        projectScreen(camera, width, height),
      );
      expect(Math.abs(p.x)).toBeLessThan(width / 2);
      expect(Math.abs(p.y)).toBeLessThan(height / 2);
    }
  });
  it('마지막 프레임에서 뷰포트 좌표로 돌아온다', () => {
    pose(camera, DURATION, width / height);
    const matrix = projectScreen(camera, width, height);
    for (const x of [-width / 2, 0, width / 2]) {
      for (const y of [-height / 2, 0, height / 2]) {
        const point = new Vector3(x, y, 0);
        expect(
          point.clone().applyMatrix4(matrix).distanceTo(point),
        ).toBeLessThan(0.001);
      }
    }
  });
});
