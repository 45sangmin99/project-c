import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  PlaneGeometry,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DISPLAY } from './camera';
import { paint, type Materials } from './materials';
import { createPeripherals } from './peripherals';

type Dimensions = [number, number, number];

export function box(
  group: Group,
  material: Material,
  size: Dimensions,
  position: Dimensions,
  radius = 0,
): Mesh {
  const geometry = radius
    ? new RoundedBoxGeometry(...size, 1, radius)
    : new BoxGeometry(...size);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...position);
  group.add(mesh);
  return mesh;
}

export function plane(
  group: Group,
  material: Material,
  width: number,
  height: number,
  position: Dimensions,
): Mesh {
  const mesh = new Mesh(new PlaneGeometry(width, height), material);
  mesh.position.set(...position);
  group.add(mesh);
  return mesh;
}

function numberPlate(number: number) {
  const map = paint(256, 128, (ctx) => {
    ctx.fillStyle = number === 7 ? '#15449c' : '#e8e7df';
    ctx.fillRect(0, 0, 256, 128);
    ctx.font = 'bold 96px Arial';
    ctx.fillStyle = number === 7 ? '#fff' : '#2b3037';
    ctx.textAlign = 'center';
    ctx.fillText(String(number).padStart(2, '0'), 128, 97);
  });
  return new MeshBasicMaterial({ map });
}

export function addDisplay(group: Group, m: Materials, number: number): void {
  // 매트한 테두리보다 조금 안쪽에 투명한 깊이 기록 면을 둔다.
  const lcd =
    number === 7
      ? new MeshBasicMaterial({
          blending: NoBlending,
          color: 0,
          opacity: 0,
          transparent: true,
        })
      : m.standby;
  const display = plane(group, lcd, DISPLAY.width, DISPLAY.height, [
    0,
    DISPLAY.y,
    number === 7 ? 0 : 0.0015,
  ]);
  if (number === 7) {
    display.renderOrder = -1;
  }
  box(group, m.metal, [0.16, 0.082, 0.006], [0, 1.392, -0.221], 0.002);
  plane(group, m.shade, 0.23, 0.124, [0.003, 1.384, -0.224]);
  plane(group, numberPlate(number), 0.156, 0.078, [0, 1.392, -0.2175]);
}

export function createStation(): Group {
  const desk = new Group();
  const top = 0.739;
  const keyboard = createPeripherals();
  keyboard.position.set(0, top, 0.33);
  desk.add(keyboard);
  return desk;
}
