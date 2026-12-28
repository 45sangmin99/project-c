import {
  CircleGeometry,
  DoubleSide,
  ShaderMaterial,
  PointLight,
  MathUtils,
  Vector3,
  type PerspectiveCamera,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  Scene,
  type Texture,
  TextureLoader,
} from 'three';
import { createReach } from './reach';
import { batch } from './batch';
import { DISPLAY } from './camera';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadEquipment } from './equipment';
import { loadFinishes } from './finishes';
import {
  createMaterials,
  paint,
  applyBakedLight,
  type Materials,
} from './materials';
import { addDisplay, box, createStation, plane } from './station';

function addClock(room: Group, m: Materials) {
  const map = paint(512, 512, (ctx) => {
    ctx.fillStyle = '#23262a';
    ctx.beginPath();
    ctx.arc(256, 256, 256, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6f6f2';
    ctx.beginPath();
    ctx.arc(256, 256, 236, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(256, 256);
    ctx.fillStyle = '#131723';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    for (let i = 0; i < 60; i++) {
      ctx.fillRect(-3, -225, 6, i % 5 === 0 ? 20 : 9);
      ctx.rotate(Math.PI / 30);
    }
    for (let i = 1; i <= 12; i++) {
      ctx.fillText(
        String(i),
        175 * Math.sin((i * Math.PI) / 6),
        16 - 175 * Math.cos((i * Math.PI) / 6),
      );
    }
    ctx.rotate(-1.2);
    ctx.fillRect(-9, -139, 18, 162);
    ctx.rotate(2.17);
    ctx.fillRect(-6, -198, 12, 220);
    ctx.rotate(2);
    ctx.fillStyle = '#c54235';
    ctx.fillRect(-3, -193, 6, 237);
  });
  const clock = new Mesh(
    new CircleGeometry(0.216, 64),
    new MeshBasicMaterial({ map }),
  );
  clock.position.set(0, 2.237, -3.91);
  room.add(clock);
  plane(room, m.shade, 0.63, 0.61, [0.02, 2.197, -3.94]);
}

function addEnvelope(room: Group, m: Materials) {
  addClock(room, m);
  const blinds = new MeshBasicMaterial({
    map: paint(512, 512, (ctx) => {
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#e5f2ff');
      sky.addColorStop(0.48, '#ffffff');
      sky.addColorStop(1, '#e2e5d7');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 512, 512);
      for (let n = 0; n < 22; n++) {
        const y = (512 * n) / 22;
        ctx.fillStyle = '#6c788065';
        ctx.fillRect(0, y, 512, 5);
        ctx.fillStyle = '#abb6bd68';
        ctx.fillRect(0, y + 5, 512, 6);
      }
      ctx.fillStyle = '#50586055';
      for (const x of [47, 465]) {
        ctx.fillRect(x, 0, 1.5, 512);
      }
    }),
  });
  blinds.color.setRGB(1.28, 1.34, 1.42);
  for (const side of [-1, 1]) {
    const panel = new Group();
    panel.position.set(2.23 * side, 0, 0.55);
    panel.rotation.y = (-side * Math.PI) / 2;
    room.add(panel);
    if (side === -1) {
      // 위쪽 채광창의 얇은 블라인드
      for (let i = -2; i <= 2; i++) {
        const center = i * 1.68;
        box(panel, m.white, [1.68, 0.97, 0.11], [center, 2.142, 0.061]);
        plane(panel, blinds, 1.606, 0.9, [center, 2.146, 0.12]);
        box(
          panel,
          m.white,
          [1.664, 0.023, 0.18],
          [center, 1.679, 0.093],
          0.003,
        );
        box(panel, m.legs, [1.603, 0.019, 0.033], [center, 2.587, 0.13]);
      }
    } else {
      // 벽걸이 냉난방기와 하단 송풍구
      for (const x of [-2.29, 1.76]) {
        const y = 2.47;
        plane(panel, m.shade, 1.77, 0.68, [x + 0.03, y - 0.087, 0.018]);
        box(panel, m.white, [1.08, 0.322, 0.207], [x, y, 0.116], 0.033);
        box(panel, m.rim, [0.97, 0.052, 0.096], [x, y - 0.109, 0.174], 0.013);
        box(
          panel,
          m.metal,
          [0.954, 0.008, 0.087],
          [x, y - 0.109, 0.191],
        ).rotation.x = 0.13;
        box(panel, m.glow, [0.024, 0.004, 0.003], [x - 0.425, y - 0.045, 0.22]);
      }
      for (let i = -4; i <= 4; i++) {
        box(panel, m.metal, [0.008, 3, 0.01], [i * 1.32 + 0.66, 1.5, 0.005]);
      }
    }
  }
  // 흡음 천장재, 매입 조명, 환기구
  const halo = new MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: paint(128, 128, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, '#fffdf8f0');
      gradient.addColorStop(1, '#fffcf500');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    }),
  });
  for (let row = -1; row <= 2; row++) {
    for (const x of [-0.9, 0.9]) {
      const z = 0.8 + row * 2.4;
      plane(room, halo, 2.15, 2.64, [x, 2.996, z]).rotation.x = Math.PI / 2;
      box(room, m.metal, [0.592, 0.035, 1.19], [x, 2.987, z]);
      plane(room, m.glow, 0.551, 1.15, [x, 2.966, z]).rotation.x = Math.PI / 2;
    }
    box(room, m.legs, [0.39, 0.01, 0.39], [0.3, 2.991, -0.1 + row * 2.4]);
    for (let n = 0; n < 6; n++) {
      box(
        room,
        m.white,
        [0.37 - n * 0.06, 0.012, 0.37 - n * 0.06],
        [0.3, 2.985 - n * 0.009, -0.1 + row * 2.4],
      );
    }
  }
}

function addDoor(room: Group, m: Materials) {
  for (const side of [-1, 1]) {
    box(room, m.metal, [0.012, 2.38, 0.14], [side * 0.671, 1.19, 4.97]);
  }
  box(room, m.metal, [0.004, 0.215, 0.045], [0.663, 1.037, 5.04]);
  box(room, m.black, [0.006, 0.052, 0.022], [0.661, 1.047, 5.04]);
  const door = new Group();
  door.position.set(-0.66, 0, 4.89);
  door.rotation.y = 1.705;
  room.add(door);
  for (const y of [0.2, 1.17, 2.1]) {
    box(door, m.metal, [0.025, 0.1, 0.041], [0, y, 0.01], 0.008);
  }
  box(door, m.metal, [0.003, 0.178, 0.026], [1.331, 1.045, 0]);
  box(door, m.legs, [0.013, 0.028, 0.017], [1.337, 1.053, 0]);
  box(door, m.rim, [0.009, 2.28, 0.06], [1.324, 1.15, 0]);
  box(door, m.metal, [0.264, 0.069, 0.058], [0.24, 2.21, 0.051], 0.006);
  box(door, m.rim, [0.41, 0.014, 0.016], [0.24, 2.26, 0.127]).rotation.y = 0.32;
  box(door, m.metal, [0.065, 0.232, 0.014], [1.246, 1.014, 0.033], 0.006);
  box(door, m.metal, [0.026, 0.028, 0.062], [1.246, 1.05, 0.07], 0.005);
  box(door, m.metal, [0.159, 0.026, 0.029], [1.178, 1.05, 0.106], 0.009);
}

function addProctorBooth(room: Group, m: Materials) {
  // 유리로 반사된 천장등과 맞은편 창은 관찰 위치에 따라 다른 곳에 맺힌다.
  const glass = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: `
      varying vec3 point;
      void main(){
        point=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader: `
      varying vec3 point;
      void main(){
        vec3 ray = normalize(point-cameraPosition);
        vec3 reflected = reflect(ray, vec3(1.,0.,0.));
        vec3 windowHit=point+reflected*(-3.26/min(reflected.x,-.01));
        float slat = step(.26,fract(windowHit.y*24.));
        float windowLight=(.13+.14*slat)*smoothstep(1.66,1.8,windowHit.y)*(1.-smoothstep(2.52,2.6,windowHit.y));
        vec3 ceilingHit=point+reflected*((3.-point.y)/max(reflected.y,.01));
        float lamps=(1.-smoothstep(.23,.31,abs(abs(ceilingHit.x)-.9)))*(1.-smoothstep(.52,.6,abs(mod(ceilingHit.z+.4,2.4)-1.2)))*step(.05,reflected.y);
        float band=1.-smoothstep(.038,.041,abs(point.y-1.375));
        float alpha=.085+windowLight+.22*lamps+.19*band;
        gl_FragColor=vec4(mix(vec3(.19,.32,.38),vec3(1.),smoothstep(.08,.26,alpha)),alpha);
      }`,
  });
  plane(room, glass, 1.29, 1.94, [1.12, 2, 4.215]).rotation.y = -Math.PI / 2;
  const end = new MeshBasicMaterial({
    color: '#94b9c3',
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: DoubleSide,
  });
  plane(room, end, 1.1, 1.94, [1.68, 2, 3.57]);
  box(room, m.rim, [0.034, 0.014, 1.25], [1.12, 1.078, 4.215]);
  box(room, m.rim, [0.034, 0.014, 1.25], [1.12, 2.927, 4.215]);
  // 모서리 너머로 보이는 감독용 모니터의 뒷면과 받침.
  const station = new Group();
  station.position.set(1.56, 1.026, 4.038);
  station.rotation.y = -0.37;
  room.add(station);
  box(station, m.rim, [0.244, 0.018, 0.19], [0, 0.009, 0], 0.004);
  box(station, m.legs, [0.078, 0.268, 0.052], [0, 0.14, 0], 0.008);
  box(station, m.rim, [0.533, 0.317, 0.035], [0, 0.3, -0.049], 0.007);
  box(station, m.black, [0.511, 0.29, 0.004], [0, 0.3, -0.03]);
  plane(station, m.shade, 0.65, 0.52, [0, 0.001, -0.025]).rotation.x =
    -Math.PI / 2;
}

interface RoomAssets {
  readonly architecture: Group;
  readonly tide: Texture;
  readonly chair: Group;
  readonly monitor: Group;
  readonly hand: Group;
}

export async function loadRoom(wallpaperUrl: string): Promise<RoomAssets> {
  const loader = new GLTFLoader();
  const texture = new TextureLoader();
  const [room, atlas, tide, equipment, finishes, hand] = await Promise.all([
    loader.loadAsync('/yeoul-onboarding/exam-room.glb'),
    texture.loadAsync('/yeoul-onboarding/irradiance.webp'),
    texture.loadAsync(wallpaperUrl),
    loadEquipment(),
    loadFinishes(),
    loader.loadAsync('/yeoul-onboarding/grip.glb'),
  ]);
  applyBakedLight(room.scene, finishes, atlas);
  return { architecture: room.scene, tide, hand: hand.scene, ...equipment };
}

export function buildRoom(
  scene: Scene,
  { architecture, tide, chair, monitor, hand }: RoomAssets,
): (time: number, camera: PerspectiveCamera) => void {
  const reach = createReach(hand);
  scene.add(architecture, reach.group);
  const m = createMaterials(tide);
  const envelope = new Group();
  addEnvelope(envelope, m);
  addDoor(envelope, m);
  addProctorBooth(envelope, m);
  scene.add(batch(envelope));
  const station = batch(createStation());
  monitor.position.y = DISPLAY.y;
  station.add(monitor);
  const rolling = new Group();
  const foot = plane(rolling, m.shade, 1.34, 1.33, [0, 0.002, 0]);
  foot.rotation.x = -Math.PI / 2;
  rolling.add(chair);
  const seat = chair.getObjectByName('seat');
  if (!seat) {
    throw new Error('의자 회전축 누락');
  }
  const pivot = seat.position.y;
  const grip = new Vector3();
  function place(number: number, x: number, z: number, rotation: number) {
    const desk = station.clone();
    addDisplay(desk, m, number);
    const stool = number === 7 ? rolling : rolling.clone();
    stool.position.z = 0.82 + 0.065 * Math.sin(number * 4);
    stool.rotation.y = 0.18 * Math.sin(number);
    desk.add(stool);
    desk.rotation.y = rotation;
    desk.position.set(x, 0, z);
    scene.add(desk);
  }
  for (let i = -1; i <= 1; i++) {
    place(i + 2, i * 1.32, -3.55, 0);
  }
  for (let i = -1; i <= 2; i++) {
    place(7 + i, DISPLAY.x, i * 1.32, -Math.PI / 2);
    place(13 - i, -DISPLAY.x, i * 1.32, Math.PI / 2);
  }

  rolling.traverse((mesh) => {
    if (mesh instanceof Mesh && mesh !== foot) {
      mesh.castShadow = mesh.receiveShadow = true;
    }
  });
  const key = new DirectionalLight('#fff6e5', 2.1);
  key.position.set(-1.55, 4, 1.5);
  key.target.position.set(0.93, 0.7, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -1.24,
    right: 1.24,
    top: 1.24,
    bottom: -1.24,
    near: 0.2,
    far: 7,
  });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.003;
  key.shadow.bias = -0.0002;
  key.shadow.radius = 4;
  const fill = new DirectionalLight('#d2e3ff', 1.04);
  fill.position.set(2, 3, -3);
  const lcd = new PointLight('#537eff', 0.1, 1.28);
  lcd.position.set(1.76, 1.14, 0);
  scene.add(
    key,
    key.target,
    lcd,
    fill,
    new HemisphereLight('#eef5ff', '#c8b9a7', 1.44),
  );

  return function moveChair(time: number, camera: PerspectiveCamera) {
    const pull = MathUtils.smootherstep(time, 4.7, 5.34);
    const sit = MathUtils.smootherstep(time, 6.36, 7.33);
    rolling.position.z = 0.92 + 0.27 * pull - 0.24 * sit;
    rolling.rotation.y = 0;
    const turn = 0.16 * (pull - sit);
    seat.rotation.y = turn;
    const press = MathUtils.smootherstep(time, 6.44, 6.62);
    seat.position.y = pivot - 0.009 * press;
    // 의자 원본의 앞쪽이 +Z다. 회전축을 기준으로 손이 닿는 윗면을 추적한다.
    grip.set(0, 1.1333 - pivot, -0.315);
    seat.localToWorld(grip);
    reach.update(time, camera, grip, turn - Math.PI / 2);
  };
}
