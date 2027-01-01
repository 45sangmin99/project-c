import {
  Box3,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PCFShadowMap,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCalendar, buildKitten, PITCH } from './tower-model';
import type { TowerMonthData } from './practice-visuals';

interface Options {
  canvas: HTMLCanvasElement;
  days: TowerMonthData['days'];
  today: string;
  dates: HTMLElement[];

  hover: (date?: string) => void;
  choose: (date: string) => void;
}

export function mountTowers({
  canvas,
  days,
  today,
  dates,
  hover,
  choose,
}: Options) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) return;
  const renderer = new WebGLRenderer({
    canvas,
    context,
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  const board = buildCalendar(days);
  const cat = buildKitten();
  const sun = new DirectionalLight(0xfff7e0, 1.83);
  sun.position.set(-4, 9, 4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -7,
    right: 7,
    bottom: -7,
    top: 7,
    near: 0.5,
    far: 23,
  });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.0008;
  sun.shadow.intensity = 0.42;
  const marker = new Mesh(
    new RoundedBoxGeometry(PITCH - 0.05, 0.059, 0.95, 2, 0.05),
    new MeshBasicMaterial({
      color: 0xcee497,
      transparent: true,
      opacity: 0.47,
    }),
  );
  marker.visible = false;
  scene.add(
    board.group,
    cat.group,
    marker,
    sun,
    new HemisphereLight(0xfffdf4, 0xffecda, 1.98),
  );

  const ray = new Raycaster();
  const ground = board.plots.map(
    ({ x, z }) =>
      new Box3(
        new Vector3(x - PITCH / 2, -0.02, z - 0.5),
        new Vector3(x + PITCH / 2, 0.05, z + 0.5),
      ),
  );
  const towers = board.plots.map(
    ({ x, z, height }) =>
      new Box3(
        new Vector3(x - 0.28, 0.05, z - 0.33),
        new Vector3(x + 0.45, Math.max(height, 0.05), z + 0.25),
      ),
  );
  const startAngle = -0.067;
  const startTilt = 0.77;
  let angle = startAngle,
    tilt = startTilt;
  let width = 0,
    height = 0;
  let pending = 0;
  const point = new Vector3();
  function draw() {
    pending = 0;
    if (!width || !height) return;
    const sin = Math.sin(angle),
      cos = Math.cos(angle);
    const above = Math.sin(tilt),
      flat = Math.cos(tilt);
    const halfX = (board.width + 0.4) / 2,
      halfZ = (board.depth + 0.48) / 2;
    const span = Math.abs(cos) * halfX + Math.abs(sin) * halfZ;
    const bottom =
      (Math.abs(sin) * halfX + Math.abs(cos) * halfZ) * above + 0.26;
    let top = bottom;
    for (const plot of board.plots) {
      const y =
        -(plot.x * sin + (plot.z + 0.27) * cos) * above +
        (plot.height + 0.62) * flat;
      top = Math.max(top, y + 0.34);
    }
    const scale = Math.min(
      (width - 16) / (2 * span),
      (height - 12) / (top + bottom),
    );
    const center = (top - bottom) / 2;
    camera.left = -width / scale / 2;
    camera.right = -camera.left;
    camera.top = height / scale / 2 + center;
    camera.bottom = center - height / scale / 2;
    camera.position.set(sin * flat * 20, above * 20, cos * flat * 20 - 0.27);
    camera.lookAt(0, 0, -0.27);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    cat.group.rotation.order = 'YXZ';
    cat.group.rotation.y = angle;
    cat.group.rotation.x = -0.59 * tilt;
    // 날짜가 놓일 공간에서 카메라 쪽으로 검사해 앞줄 탑에 가려지는 글자만 숨긴다.
    const padding = Math.min(0.177, (width < 460 ? 5.5 : 7) / scale);
    const direction = new Vector3(sin * flat, above, cos * flat);
    const obstacles = towers.map((box) =>
      box.max.y > 0.1
        ? box
            .clone()
            .expandByVector(new Vector3(padding, padding * 0.75, padding))
        : box,
    );
    const head = cat.group.position.clone().add(new Vector3(0, 0.27, 0));
    obstacles.push(
      new Box3()
        .setFromCenterAndSize(head, new Vector3(0.8, 0.7, 0.65))
        .expandByScalar(padding),
    );
    board.plots.forEach(({ x, z }, i) => {
      const label = dates[i];
      ray.ray.direction.copy(direction);
      const anchor = ray.ray.origin;
      const visible = [0.27, 0.35, 0.1, -0.1, -0.28].some((delta) => {
        anchor.set(x - 0.47, 0.061, z + delta);
        return (
          tilt > 1.45 ||
          !obstacles.some(
            (box, j) =>
              j !== i && box.max.y > 0.2 && ray.ray.intersectsBox(box),
          )
        );
      });
      label.dataset.occluded = String(!visible);
      point.copy(anchor).project(camera);
      label.style.transform =
        'translate3d(' +
        ((point.x + 1) * width * 0.5).toFixed(1) +
        'px,' +
        ((1 - point.y) * height * 0.5).toFixed(1) +
        'px,0) translate(-50%,-50%)';
    });
    renderer.render(scene, camera);
  }
  function redraw() {
    if (!pending) pending = requestAnimationFrame(draw);
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    redraw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  function perch(date: string) {
    const plot = board.plots.find((p) => p.date === date);
    if (!plot) return;
    cat.group.position.set(plot.x + 0.085, plot.height + 0.01, plot.z - 0.045);
    redraw();
  }
  function highlight(date?: string) {
    const plot = board.plots.find((p) => p.date === date);
    marker.visible = !!plot;
    if (plot) marker.position.set(plot.x, 0.019, plot.z);
    redraw();
  }
  function hit(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new Vector2(
        (2 * (event.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (event.clientY - rect.top)) / rect.height,
      ),
      camera,
    );
    let distance = Infinity;
    let date;
    for (let i = 0; i < ground.length; i++) {
      for (const target of [ground[i], towers[i]]) {
        if (!ray.ray.intersectBox(target, point)) continue;
        const d = ray.ray.origin.distanceToSquared(point);
        if (d < distance) {
          distance = d;
          date = board.plots[i].date;
        }
      }
    }
    return date;
  }
  let drag:
    | {
        id: number;
        x: number;
        y: number;
        angle: number;
        tilt: number;
        moved: boolean;
      }
    | undefined;
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      angle,
      tilt,
      moved: false,
    };
  }
  function move(e: PointerEvent) {
    if (!drag) {
      if (e.pointerType === 'mouse') hover(hit(e));
      return;
    }
    if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) hover();
    drag.moved = true;
    angle = drag.angle - (dx * 5) / width;
    tilt = MathUtils.clamp(drag.tilt + (dy * 2) / height, 0.27, 1.55);
    redraw();
  }
  function end(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && e.type === 'pointerup') {
      const date = hit(e);
      if (date && date <= today) choose(date);
    }
    drag = undefined;
  }
  function leave() {
    hover();
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('webglcontextrestored', redraw);
  return {
    perch,
    highlight,
    rotate(step: number) {
      angle += (step * Math.PI) / 6;
      redraw();
    },
    reset(overhead = false) {
      angle = overhead ? 0 : startAngle;
      tilt = overhead ? 1.55 : startTilt;
      redraw();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(pending);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('lostpointercapture', end);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('webglcontextrestored', redraw);
      board.dispose();
      cat.dispose();
      sun.shadow.dispose();
      marker.geometry.dispose();
      marker.material.dispose();
      renderer.dispose();
    },
  };
}
