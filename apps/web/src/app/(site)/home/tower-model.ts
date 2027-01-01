import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Matrix4,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { calendarLayout, type TowerMonthData } from './practice-visuals';

export const PITCH = 1.36;
export const LEVEL = 0.435;
const TAU = 2 * Math.PI;

const CANOPY = [
  '',
  '#afcf5e',
  '#8ec34b',
  '#65ae43',
  '#418843',
  '#20673b',
  '#104c33',
];

// 같은 모양의 기둥, 발판, 잎을 모아서 한 번에 그린다.
function parts() {
  const shapes = {
    slab: new RoundedBoxGeometry(1, 1, 1, 1, 0.07),
    box: new BoxGeometry(),
    post: new CylinderGeometry(0.5, 0.5, 1, 12),
    ball: new SphereGeometry(0.5, 12, 8),
    ear: new ConeGeometry(0.5, 1, 9),
    band: new TorusGeometry(0.5, 0.055, 6, 24, Math.PI),
  };
  const sets = new Map<BufferGeometry, { matrix: Matrix4; color: Color }[]>();
  const item = new Object3D();
  function add(
    shape: keyof typeof shapes,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    yaw = 0,
    pitch = 0,
  ) {
    item.position.set(x, y, z);
    item.scale.set(w, h, d);
    item.rotation.set(pitch, yaw, roll);
    item.updateMatrix();
    const geometry = shapes[shape];
    const list = sets.get(geometry) ?? [];
    list.push({ matrix: item.matrix.clone(), color: new Color(color) });
    sets.set(geometry, list);
  }
  function build() {
    const group = new Group();
    const material = new MeshLambertMaterial();
    for (const [geometry, list] of sets) {
      const mesh = new InstancedMesh(geometry, material, list.length);
      list.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);
    }
    function dispose() {
      group.children.forEach((child) => {
        if (child instanceof InstancedMesh) child.dispose();
      });
      Object.values(shapes).forEach((shape) => shape.dispose());
      material.dispose();
    }
    return { group, dispose };
  }
  return { add, build };
}

export function buildKitten() {
  const { add, build } = parts();
  const ink = '#0c1013';
  const green = '#00865b';
  add('ball', ink, 0, 0.13, -0.04, 0.49, 0.3, 0.36);
  add('ball', ink, 0, 0.28, 0.02, 0.57, 0.45, 0.42);
  add('band', green, 0, 0.29, 0.06, 0.56, 0.51, 0.42);
  for (const s of [-1, 1]) {
    add('ear', ink, s * 0.175, 0.484, 0, 0.24, 0.25, 0.16, -s * 0.23);
    add('ball', green, s * 0.277, 0.275, 0.065, 0.14, 0.23, 0.19);
    add('ball', '#ffffff', s * 0.092, 0.285, 0.209, 0.166, 0.185, 0.075);
    add('ball', ink, s * 0.064, 0.25, 0.245, 0.079, 0.097, 0.04);
    add('ball', ink, s * 0.17, 0.07, 0.18, 0.16, 0.115, 0.16);
  }
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    add(
      'ball',
      ink,
      0.21 + 0.19 * Math.sin(t * 1.85),
      0.087 + 0.26 * t * t,
      -0.08,
      0.089,
      0.103,
      0.089,
    );
  }
  const kitten = build();
  kitten.group.children.forEach((part) => {
    part.receiveShadow = false;
    part.castShadow = false;
  });
  return kitten;
}

export function buildCalendar(days: TowerMonthData['days']) {
  const { weeks, cells } = calendarLayout(days);
  const { add, build } = parts();
  const width = 7 * PITCH;
  // 한 장의 달력 위에 선만 긋고, 제출 여부와 관계없이 종이색은 유지한다.
  const depth = weeks + 0.55;
  add('slab', '#b68450', 0, -0.19, -0.27, width + 0.34, 0.15, depth + 0.34);
  add('slab', '#f4dcaa', 0, -0.116, -0.27, width + 0.32, 0.13, depth + 0.32);
  add('slab', '#fff6df', 0, -0.065, -0.27, width + 0.26, 0.11, depth + 0.26);
  const spine = -weeks / 2 - 0.55;
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * PITCH;
    for (const offset of [-0.11, 0.11]) {
      add(
        'ball',
        '#916440',
        x + offset,
        -0.005,
        spine + 0.056,
        0.108,
        0.013,
        0.108,
      );
      add(
        'band',
        '#987148',
        x + offset,
        -0.03,
        spine - 0.09,
        0.33,
        0.38,
        0.77,
        0,
        Math.PI / 2,
      );
    }
  }
  const line = '#c2b99b';
  for (let col = 0; col <= 7; col++) {
    add('box', line, (col - 3.5) * PITCH, -0.006, 0, 0.018, 0.014, weeks);
  }
  for (let row = 0; row <= weeks; row++) {
    add('box', line, 0, -0.006, row - weeks / 2, width + 0.018, 0.014, 0.018);
  }
  const plots = cells.map(({ column, week, date, floors }, i) => {
    const x = (column - 3) * PITCH;
    const z = week - (weeks - 1) / 2;
    const cx = x + 0.085,
      cz = z - 0.045;
    if (floors) {
      // 각 층은 로프를 감은 지주 위에 놓이고, 세 층부터는 숨숨집이 생긴다.
      for (let j = 0; j < floors; j++) {
        const y = j * LEVEL;
        const last = j === floors - 1;
        const sx = cx + (last ? 0 : j % 2 ? 0.075 : -0.075);
        if (j === 1 && floors >= 3) {
          add('slab', '#f4c484', cx, y + 0.18, cz, 0.56, 0.376, 0.44);
          add(
            'ball',
            '#714124',
            cx,
            y + 0.165,
            cz + 0.215,
            0.256,
            0.265,
            0.035,
          );
          for (const s of [-1, 1])
            add(
              'ear',
              '#714124',
              cx + s * 0.082,
              y + 0.282,
              cz + 0.22,
              0.092,
              0.1,
              0.032,
              -s * 0.2,
            );
          add('ball', '#a96336', cx - 0.28, y + 0.186, cz, 0.022, 0.157, 0.157);
        } else {
          for (const sign of [-1, 1]) {
            const px = cx + sign * 0.147,
              pz = cz - sign * 0.073;
            add('post', '#ffdfa7', px, y + 0.19, pz, 0.134, 0.39, 0.134);
            for (const dy of [0.048, 0.18, 0.316])
              add('post', '#d89f63', px, y + dy, pz, 0.14, 0.024, 0.14);
          }
          if (j % 2 === 0) {
            add(
              'post',
              '#92602d',
              sx + 0.216,
              y + 0.275,
              cz + 0.176,
              0.016,
              0.225,
              0.016,
            );
            add(
              'ball',
              '#f57b29',
              sx + 0.216,
              y + 0.137,
              cz + 0.176,
              0.119,
              0.119,
              0.119,
            );
          }
        }
        const w = last ? 0.72 : 0.635,
          d = last ? 0.557 : 0.49;
        add('slab', '#c78245', sx, y + LEVEL - 0.065, cz, w, 0.078, d);
        add(
          'slab',
          last ? CANOPY[floors] : '#ffda94',
          sx,
          y + LEVEL - 0.022,
          cz,
          w + 0.012,
          0.067,
          d + 0.012,
        );
      }
      for (const sign of [-1, 1]) {
        add(
          'ball',
          sign === 1 ? '#508738' : '#719d3e',
          x - 0.438 + sign * 0.04,
          0.12,
          z - 0.25,
          0.082,
          0.215,
          0.095,
          -sign * 0.55,
        );
      }
      if (i % 3 === 0) {
        for (let j = 0; j < 5; j++)
          add(
            'ball',
            '#fffef2',
            x + 0.448 + 0.05 * Math.sin((TAU * j) / 5),
            0.146,
            z + 0.29 + 0.05 * Math.cos((TAU * j) / 5),
            0.083,
            0.076,
            0.081,
          );
        add('ball', '#ffaf26', x + 0.448, 0.176, z + 0.29, 0.083, 0.078, 0.083);
      }
    }
    return { date, x, z, height: floors * LEVEL + 0.012 };
  });
  return { ...build(), plots, width, depth };
}
