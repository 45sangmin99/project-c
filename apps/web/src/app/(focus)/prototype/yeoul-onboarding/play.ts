import {
  MathUtils,
  DirectionalLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Texture,
  WebGLRenderer,
} from 'three';
import { DISPLAY, DURATION, pose, projectScreen } from './camera';
import { createLens } from './lens';
import { buildRoom, loadRoom } from './room';

interface Playback {
  readonly wallpaperUrl: string;
  readonly canvas: HTMLCanvasElement;
  readonly tide: HTMLDivElement;
  readonly screen: HTMLDivElement;
  readonly signal: AbortSignal;
  readonly ready: () => void;
  readonly finish: () => void;
}

function dispose(scene: Scene) {
  const resources = new Set<{ dispose(): void }>();
  scene.traverse((mesh) => {
    if (mesh instanceof DirectionalLight) {
      resources.add(mesh.shadow);
    }
    if (!(mesh instanceof Mesh)) {
      return;
    }
    resources.add(mesh.geometry);
    resources.add(mesh.material);
    for (const value of Object.values(mesh.material)) {
      if (value instanceof Texture) {
        resources.add(value);
      }
    }
  });
  resources.forEach((resource) => resource.dispose());
}

export async function play({
  wallpaperUrl,
  canvas,
  tide,
  screen,
  signal,
  ready,
  finish,
}: Playback): Promise<void> {
  const room = await loadRoom(wallpaperUrl);
  if (signal.aborted) {
    return;
  }
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.045, 22);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
  renderer.debug.onShaderError = () => {
    throw new Error('시험장 셰이더 초기화 실패');
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const lens = createLens(renderer, camera);
  let frame = 0;
  let width = 0;
  let height = 0;
  let start: number | undefined;
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      screen.style.removeProperty('transform');
      tide.style.removeProperty('width');
      tide.style.removeProperty('height');
      lens.dispose();
      dispose(scene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
    { once: true },
  );
  const moveChair = buildRoom(scene, room);
  function render(time: number) {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      renderer.setPixelRatio(
        Math.min(devicePixelRatio, 1.75, Math.sqrt(2200000 / (width * height))),
      );
      renderer.setSize(width, height, false);
    }
    pose(camera, time, width / height);
    moveChair(time, camera);
    renderer.shadowMap.needsUpdate = time === 0 || (time > 4.05 && time < 7.6);
    const matrix = projectScreen(camera, width, height);
    // 마지막으로 보이는 테두리가 사라지면 바깥쪽의 여분만 걷어 낸다.
    const extra = 1 - MathUtils.smoothstep(time, 9.1, 9.87);
    const aspect = DISPLAY.width / DISPLAY.height;
    tide.style.width =
      width + Math.max(0, height * aspect - width) * extra + 'px';
    tide.style.height =
      height + Math.max(0, width / aspect - height) * extra + 'px';
    screen.style.transform =
      time > DURATION - 0.025
        ? ''
        : 'matrix3d(' + matrix.elements.join(',') + ')';
    lens.render(scene, time);
  }
  function tick(now: number) {
    if (signal.aborted) {
      return;
    }
    start ??= now;
    const time = (now - start) / 1000;
    if (time > DURATION) {
      finish();
      return;
    }
    try {
      render(time);
      frame = requestAnimationFrame(tick);
    } catch {
      finish();
    }
  }
  // 손과 가려진 LCD의 셰이더까지 1×1 타깃에서 먼저 그린다.
  pose(camera, 4.9, 1.6);
  moveChair(4.9, camera);
  lens.prepare(scene);
  render(0);
  ready();
  if (!signal.aborted) {
    // 첫 GPU 제출에 걸린 시간을 첫걸음의 이동 거리로 계산하지 않는다.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(tick);
    });
  }
}
