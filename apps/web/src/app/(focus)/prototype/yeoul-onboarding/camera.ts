import { MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three';

// 단위는 m. 표시 면의 원점은 가운데, 법선은 통로(-X)를 향한다.
export const DISPLAY = { x: 1.92, y: 1.107, width: 0.5978, height: 0.33633 };
export const DURATION = 10;
const SCREEN = new Matrix4()
  .makeRotationY(-Math.PI / 2)
  .setPosition(DISPLAY.x, DISPLAY.y, 0);

// 시간, 눈의 XYZ(m), 좌우·상하 시선, 머리 기울기(도).
// 시선이 먼저 등받이에 닿은 뒤 옆걸음으로 좌판을 돌아 들어간다.
const PATH = [
  [0, 0.04, 1.61, 5.95, 1, 6, 0],
  [1, -0.015, 1.62, 4.88, -1, 6, 0.08],
  [2, -0.085, 1.615, 3.54, 2, 7, 0],
  [3, -0.07, 1.62, 2.11, 9, 9, -0.25],
  [3.65, 0.003, 1.614, 1.24, 29, 12, -0.85],
  [4.1, 0.154, 1.585, 0.646, 53, 16, -0.5],
  [4.62, 0.26, 1.47, 0.36, 56, 26, 1],
  [4.8, 0.25, 1.465, 0.354, 56, 27, 1.2],
  [5.32, 0.105, 1.45, 0.436, 53, 30, 1.8],
  [5.55, 0.26, 1.465, 0.53, 55, 34, 1.3],
  [5.9, 0.706, 1.497, 0.555, 59, 39, -0.7],
  [6.21, 1.103, 1.459, 0.268, 69, 43, -2],
  [6.4, 1.159, 1.33, 0.078, 81, 36, -1.45],
  [6.65, 0.995, 1.13, 0.009, 89.75, 18.5, 0.25],
  [6.92, 1.034, 1.18, -0.008, 90.6, 8, 0.33],
  [7.49, 1.149, 1.16, 0, 90, 3.93, 0],
];

// 비균등 시간 간격의 Hermite 곡선. 방향 전환 지점은 축별 속도를 0으로 제한한다.
function sample(time: number) {
  let index = 0;
  while (index < PATH.length - 2 && time > PATH[index + 1][0]) {
    index++;
  }
  const from = PATH[index];
  const to = PATH[index + 1];
  const dt = to[0] - from[0];
  const t = Math.min(1, (time - from[0]) / dt);
  function velocity(i: number, axis: number) {
    const a = PATH[i - 1],
      b = PATH[i],
      c = PATH[i + 1];
    if (!c) {
      return 0;
    }
    const right = (c[axis] - b[axis]) / (c[0] - b[0]);
    if (!a) {
      return right * 0.62;
    }
    const left = (b[axis] - a[axis]) / (b[0] - a[0]);
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  }
  return from.map((a, axis) => {
    const start = velocity(index, axis) * dt;
    const end = velocity(index + 1, axis) * dt;
    return (
      a +
      (to[axis] - a) * t * t * (3 - 2 * t) +
      t * (1 - t) * ((1 - t) * start - t * end)
    );
  });
}

export function pose(
  camera: PerspectiveCamera,
  seconds: number,
  aspect: number,
): void {
  const [, x, y, z, yaw, pitch, roll] = sample(seconds);
  const gait =
    MathUtils.smoothstep(seconds, 0, 0.7) *
    (1 - MathUtils.smoothstep(seconds, 3.52, 4.54));
  const step =
    5.61 * seconds +
    0.14 * Math.sin(3 * seconds) -
    0.62 * Math.max(0, seconds - 3.46) ** 2;
  const sway = Math.sin(step) * gait;
  const focus = MathUtils.smootherstep(seconds, 7.49, DURATION);
  const portrait = 1 - MathUtils.smoothstep(aspect, 0.44, 1.45);
  // 세로 구도에서 손과 07번 화면을 함께 담는다.
  const framing =
    portrait *
    (MathUtils.smoothstep(seconds, 3.2, 4.56) -
      MathUtils.smoothstep(seconds, 5.47, 6.19));
  // 포스터에 찍힌 세로 화각에서 양옆 또는 위아래만 자른다.
  const initial = MathUtils.radToDeg(
    2 * Math.atan(Math.min(0.96, Math.max(0.59, 0.94 / aspect))),
  );
  const fov = MathUtils.lerp(
    initial,
    51 + 21 * portrait,
    MathUtils.smoothstep(seconds, 5.85, 7.49),
  );
  const fitHeight = Math.min(DISPLAY.height, DISPLAY.width / aspect);
  // 화면의 겉보기 배율을 로그 공간에서 감속한다. 카메라가 유리 안으로 들어가지 않는다.
  const distance = DISPLAY.x - x;
  const viewHeight = 2 * distance * Math.tan(MathUtils.degToRad(fov / 2));
  const zoom = (fitHeight / viewHeight) ** focus;
  const advance = distance * (1 - zoom ** 0.58);
  camera.position.set(
    x + advance + 0.022 * sway,
    MathUtils.lerp(y, DISPLAY.y, focus) + 0.014 * gait * Math.sin(step * 2),
    z,
  );
  camera.rotation.set(
    -MathUtils.degToRad(
      pitch * (1 - focus) + 0.24 * gait * Math.sin(step * 2 - 0.6),
    ),
    -MathUtils.degToRad(yaw + 10.5 * framing + 0.25 * sway),
    MathUtils.degToRad(roll) + 0.004 * sway,
    'YXZ',
  );
  camera.aspect = aspect;
  camera.fov = MathUtils.radToDeg(
    2 * Math.atan((viewHeight * zoom) / (2 * (distance - advance))),
  );
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// CSS와 WebGL이 같은 투영 행렬을 쓴다. CSS의 아래쪽이 +Y이고 변환 원점은 중앙이다.
export function projectScreen(
  camera: PerspectiveCamera,
  width: number,
  height: number,
): Matrix4 {
  const unit = Math.min(DISPLAY.width / width, DISPLAY.height / height);
  const matrix = new Matrix4()
    .makeScale(width / 2, -height / 2, 1)
    .multiply(camera.projectionMatrix)
    .multiply(camera.matrixWorldInverse)
    .multiply(SCREEN)
    .scale(new Vector3(unit, -unit, 1));
  matrix.multiplyScalar(1 / matrix.elements[15]);
  // 깊이 판정은 캔버스의 표시 면이 담당한다.
  const m = matrix.elements;
  m[2] = m[6] = m[8] = m[9] = m[11] = m[14] = 0;
  m[10] = 1;
  return matrix;
}
