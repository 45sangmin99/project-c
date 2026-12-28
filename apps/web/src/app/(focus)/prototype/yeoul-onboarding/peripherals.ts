import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint } from './materials';

type Key = string | [label: string, width: number, height?: number];

const LETTERS = 'QWERTYUIOPASDFGHJKLZXCVBNM';
const HANGUL = 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ';

// 키캡의 경사진 옆면과 인쇄된 윗면을 한 메시와 한 장의 텍스처로 만든다.
function createKeycaps() {
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const map = paint(1320, 420, (context) => {
    context.scale(3, 3);
    context.fillStyle = '#1b1e23';
    context.fillRect(0, 0, 440, 140);
    context.translate(220, 70);
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    function row(column: number, z: number, keys: Key[]) {
      let left = (column - 11.5) * 18.4;
      for (const key of keys) {
        const [label, width, height = 1] =
          typeof key === 'string' ? [key, 1] : key;
        const x = left + width * 9.2;
        const center = z + (height - 1) * 9.5;
        left += width * 18.4;
        const start = positions.length / 3;
        for (const [inset, y] of [
          [0, 10],
          [1.1, 16],
          [1.8, 16.7],
        ]) {
          const w = width * 9.2 - 0.65 - inset;
          const d = height * 9.5 - 0.95 - inset;
          for (const [dx, dz] of [
            [-w, 1 - d],
            [-w, d - 1],
            [1 - w, d],
            [w - 1, d],
            [w, d - 1],
            [w, 1 - d],
            [w - 1, -d],
            [1 - w, -d],
          ]) {
            positions.push(x + dx, y, center + dz);
            uvs.push(0.5 + (x + dx) / 440, 0.5 - (center + dz) / 140);
          }
        }
        for (let i = 0; i < 16; i++) {
          const a = start + i;
          const b = i % 8 === 7 ? a - 7 : a + 1;
          indices.push(a, b, b + 8, a, b + 8, a + 8);
        }
        for (let i = 1; i < 7; i++) {
          indices.push(start + 16, start + 16 + i, start + 17 + i);
        }
        const w = width * 18.4 - 3.7;
        const d = height * 19 - 4.3;
        context.beginPath();
        context.roundRect(x - w / 2, center - d / 2, w, d, 1.7);
        context.fillStyle = '#41454b';
        context.fill();
        context.fillStyle = '#ebeff5';
        context.font =
          label.length > 1 ? '3.1px sans-serif' : 'bold 4.2px sans-serif';
        const letter = label.length === 1 ? LETTERS.indexOf(label) : -1;
        if (letter >= 0) {
          context.fillText(label, x - 3, center - 2.5);
          context.fillText(HANGUL[letter], x + 2.6, center + 2.5);
        } else {
          context.fillText(label, x, center, w - 2);
        }
      }
    }

    row(0, -54, ['Esc']);
    for (let i = 0; i < 3; i++) {
      row(
        2 + i * 4.5,
        -54,
        [1, 2, 3, 4].map((n) => 'F' + (n + i * 4)),
      );
    }
    row(0, -29, ['`', ...'1234567890-=', ['Backspace', 2]]);
    row(0, -10, [['Tab', 1.5], ...'QWERTYUIOP[]', ['\\', 1.5]]);
    row(0, 9, [['Caps Lock', 1.75], ...'ASDFGHJKL;', "'", ['Enter', 2.25]]);
    row(0, 28, [['Shift', 2.25], ...'ZXCVBNM,./', ['Shift', 2.75]]);
    row(0, 47, [
      ['Ctrl', 1.25],
      '❖',
      'Alt',
      '한자',
      ['', 6.5],
      '한/영',
      'Alt',
      '☰',
      ['Ctrl', 1.25],
    ]);
    row(15.5, -54, ['PrtSc', 'ScrLk', 'Pause']);
    row(15.5, -29, ['Ins', 'Home', 'PgUp']);
    row(15.5, -10, ['Del', 'End', 'PgDn']);
    row(16.5, 28, ['↑']);
    row(15.5, 47, ['←', '↓', '→']);
    row(19, -29, ['Num', '/', '*', '−']);
    row(19, -10, ['7', '8', '9', ['+', 1, 2]]);
    row(19, 9, [...'456']);
    row(19, 28, ['1', '2', '3', ['Enter', 1, 2]]);
    row(19, 47, [['0', 2], '.']);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshStandardMaterial({ map, roughness: 0.64 }));
}

function createMouse() {
  const mouse = new Group();
  const shell = new SphereGeometry(1, 24, 16);
  const points = shell.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const z = points.getZ(i);
    points.setXYZ(
      i,
      points.getX(i) * (31 + 3 * Math.sin(z * 4)),
      Math.max(0, 8 + points.getY(i) * (29 + 10 * z)),
      z * 56,
    );
  }
  shell.computeVertexNormals();
  mouse.add(
    new Mesh(
      shell,
      new MeshStandardMaterial({ color: 0x30343a, roughness: 0.47 }),
    ),
  );

  const rubber = new MeshStandardMaterial({ color: 0x0c0e10 });
  const seam = new CatmullRomCurve3(
    Array.from({ length: 10 }, (_, i) => {
      const angle = (i * Math.PI) / 18;
      return new Vector3(
        0,
        8 + Math.sin(angle) * (29 - 10 * Math.cos(angle)),
        -56 * Math.cos(angle),
      );
    }),
  );
  mouse.add(new Mesh(new TubeGeometry(seam, 18, 0.65, 5), rubber));
  const wheel = new Mesh(new CylinderGeometry(10, 10, 7, 18), rubber);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(0, 25, -26);
  mouse.add(wheel);
  return mouse;
}

// 제작 단위는 mm. 케이블과 접촉 그림자는 같은 경로를 공유한다.
export function createPeripherals(): Group {
  const group = new Group();
  group.scale.setScalar(0.001);
  const plastic = new MeshStandardMaterial({
    color: 0x20242a,
    roughness: 0.62,
  });
  const base = new Mesh(new RoundedBoxGeometry(440, 11, 137, 2, 4), plastic);
  base.position.y = 5.5;
  group.add(base, createKeycaps());
  const led = new Mesh(
    new RoundedBoxGeometry(5, 1, 1.5, 1),
    new MeshStandardMaterial({ emissive: 0x7fe3c2 }),
  );
  led.position.set(160, 11, -54);
  group.add(led);

  const cloth = paint(416, 424, (context) => {
    context.fillStyle = '#303640';
    context.fillRect(0, 0, 416, 424);
    context.strokeStyle = '#515964';
    context.setLineDash([3, 2]);
    context.strokeRect(4, 4, 408, 416);
    context.shadowBlur = 18;
    context.shadowColor = '#000';
    context.fillStyle = '#0e1014';
    context.beginPath();
    context.ellipse(198, 226, 55, 99, 0, 0, 2 * Math.PI);
    context.fill();
  });
  const pad = new Mesh(
    new RoundedBoxGeometry(208, 4, 212, 1, 2),
    new MeshLambertMaterial({ map: cloth }),
  );
  pad.position.set(340, 2, -5);
  const mouse = createMouse();
  mouse.position.set(335, 4, 0);
  group.add(pad, mouse);

  const grommet = new Mesh(new CylinderGeometry(23, 25, 3, 24), plastic);
  grommet.position.set(310, 1.5, -490);
  const hole = new Mesh(
    new CylinderGeometry(11, 11, 1, 20),
    new MeshLambertMaterial({ color: 0x060608 }),
  );
  hole.position.set(310, 3, -490);
  group.add(grommet, hole);
  const cables = [
    new CatmullRomCurve3([
      new Vector3(0, 7, -64),
      new Vector3(9, 3, -133),
      new Vector3(143, 2, -218),
      new Vector3(193, 2, -383),
      new Vector3(307, 6, -489),
      new Vector3(307, 0, -492),
    ]),
    new CatmullRomCurve3([
      new Vector3(335, 12, -52),
      new Vector3(331, 8, -123),
      new Vector3(380, 2, -248),
      new Vector3(369, 2, -391),
      new Vector3(314, 6, -488),
      new Vector3(314, 0, -492),
    ]),
  ];
  for (const cable of cables) {
    group.add(new Mesh(new TubeGeometry(cable, 44, 1.75, 6), plastic));
  }
  const shadow = paint(768, 680, (context) => {
    context.translate(266, 539);
    context.shadowColor = '#000';
    context.shadowBlur = 10;
    context.shadowOffsetY = 3;
    context.fillRect(-218, -66, 436, 132);
    context.shadowBlur = 5;
    context.fillRect(238, -109, 204, 208);
    context.lineWidth = 2;
    for (const cable of cables) {
      context.beginPath();
      for (const point of cable.getPoints(44)) {
        context.lineTo(point.x, point.z);
      }
      context.stroke();
    }
  });
  const contacts = new Mesh(
    new PlaneGeometry(768, 680),
    new MeshLambertMaterial({
      map: shadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  contacts.rotation.x = -Math.PI / 2;
  contacts.position.set(118, 0.4, -199);
  group.add(contacts);
  return group;
}
