import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';

interface Reach {
  readonly group: Group;
  readonly update: (
    time: number,
    camera: PerspectiveCamera,
    grip: Vector3,
    yaw: number,
  ) => void;
}

const UP = new Vector3(0, 1, 0);
const ARM = 0.33;
const FOREARM = 0.285;
const SIDES = 84;
const ROWS = 52;

function knit() {
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const x = (i / 4) % 128,
      y = Math.floor(i / 512);
    const thread = Math.cos((Math.PI * (x + Math.abs((y % 6) - 3) * 0.6)) / 2);
    const value = 185 + thread * 36 + 25 * Math.sin(x * y * 2.17);
    pixels.set([value, value, value, 255], i);
  }
  const map = new DataTexture(pixels, 128, 128);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// 손목의 시보리부터 팔꿈치 너머까지 하나로 이어지는 니트 소매.
function createSleeve() {
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(SIDES * ROWS * 3), 3);
  const colors = new BufferAttribute(new Float32Array(SIDES * ROWS * 3), 3);
  const uv = new BufferAttribute(new Float32Array(SIDES * ROWS * 2), 2);
  const offsets = new Float32Array(SIDES * ROWS * 2);
  const indices: number[] = [];
  const color = new Color('#333841');
  const seams = new Color('#242833');
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < SIDES; column++) {
      const index = row * SIDES + column;
      const next = row * SIDES + ((column + 1) % SIDES);
      if (row < ROWS - 1) {
        indices.push(
          index,
          next,
          index + SIDES,
          next,
          next + SIDES,
          index + SIDES,
        );
      }
      const angle = (2 * Math.PI * column) / SIDES;
      const cuff = row < 7;
      const rib = Math.cos(42 * angle);
      const fold = Math.sin(row * 1.6 + 2 * Math.sin(angle * 3 + row * 0.31));
      const radius = cuff
        ? [0.019, 0.033, 0.035, 0.0355, 0.036, 0.037, 0.036][row] +
          0.00045 * rib
        : 0.041 +
          0.01 * MathUtils.smoothstep(row, 7, 35) +
          0.003 * fold +
          0.002 * Math.sin(4 * angle + row * 0.35);
      offsets[index * 2] = Math.cos(angle) * radius;
      offsets[index * 2 + 1] = Math.sin(angle) * radius * (cuff ? 0.86 : 0.97);
      uv.setXY(index, (column / SIDES) * 3, row * 0.133);
      const shade = cuff ? 0.91 + 0.24 * rib : 0.99 + 0.07 * fold;
      const fabric = cuff ? seams : color;
      colors.setXYZ(
        index,
        fabric.r * shade,
        fabric.g * shade,
        fabric.b * shade,
      );
    }
  }
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(indices);
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({
      roughness: 0.96,
      vertexColors: true,
      map: knit(),
    }),
  );
  mesh.frustumCulled = false;

  const tangent = new Vector3();
  const center = new Vector3();
  const along = new Vector3();
  const across = new Vector3();
  const vertical = new Vector3();
  const direction = new Vector3();
  const bend = new Vector3();
  const point = new Vector3();

  function fit(
    wrist: Vector3,
    rotation: Quaternion,
    elbow: Vector3,
    shoulder: Vector3,
  ) {
    along.set(0.573, 0, 0.82).applyQuaternion(rotation);
    across.set(0.82, 0, -0.573).applyQuaternion(rotation);
    direction.subVectors(elbow, wrist).normalize();
    bend.subVectors(shoulder, elbow).normalize();
    along.lerp(direction, 0.72).normalize();
    for (let row = 0; row < ROWS; row++) {
      const distance =
        row <= 7
          ? [-0.008, -0.008, -0.005, 0.004, 0.013, 0.02, 0.022, 0.024][row]
          : 0.024 + (row - 7) * 0.011;
      const move = MathUtils.smoothstep(distance, 0.016, 0.128);
      const elbowBlend = MathUtils.smoothstep(
        distance,
        FOREARM - 0.06,
        FOREARM + 0.06,
      );
      tangent
        .copy(along)
        .lerp(direction, move)
        .lerp(bend, elbowBlend)
        .normalize();
      center
        .copy(wrist)
        .addScaledVector(along, distance * (1 - move))
        .addScaledVector(direction, distance * move);
      point.copy(elbow).addScaledVector(bend, distance - FOREARM);
      center.lerp(point, elbowBlend);
      vertical.crossVectors(tangent, across).normalize();
      across.crossVectors(vertical, tangent).normalize();
      for (let column = 0; column < SIDES; column++) {
        const index = row * SIDES + column;
        point
          .copy(center)
          .addScaledVector(across, offsets[2 * index])
          .addScaledVector(vertical, offsets[2 * index + 1]);
        positions.setXYZ(index, point.x, point.y, point.z);
      }
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return { mesh, fit };
}

// grip.glb는 MakeHuman의 CC0 base.obj와 default_weights.mhw에서 오른손만 추출했다.
// 손가락마다 세 마디를 굽혀 지름 31.6mm인 등받이 림을 감싸도록 만든 두 단계 자세.
// https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data
export function createReach(hand: Group): Reach {
  const group = new Group();
  const sleeve = createSleeve();
  const skin = hand.getObjectByName('Grip');
  if (!(skin instanceof Mesh) || skin.morphTargetInfluences?.length !== 2) {
    throw new Error('오른손의 쥐기 자세를 찾을 수 없습니다.');
  }
  const palm = skin;
  const weights = skin.morphTargetInfluences;
  group.add(hand, sleeve.mesh);
  group.visible = false;
  group.traverse((node) => {
    if (node instanceof Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  const shoulder = new Vector3();
  const elbow = new Vector3();
  const arm = new Vector3();
  const pole = new Vector3();
  const offset = new Vector3();

  function update(
    time: number,
    camera: PerspectiveCamera,
    grip: Vector3,
    yaw: number,
  ) {
    group.visible = time > 4.15 && time < 5.93;
    if (!group.visible) {
      return;
    }
    const reach = MathUtils.smootherstep(time, 4.15, 4.62);
    const release = MathUtils.smootherstep(time, 5.42, 5.93);
    const contact = reach - release;
    // 화면 밖으로 내려간 팔의 끝단이 바닥에 잘린 그림자를 남기지 않게 한다.
    palm.castShadow = sleeve.mesh.castShadow = time > 4.34 && time < 5.65;
    const curl =
      MathUtils.smootherstep(time, 4.51, 4.69) -
      MathUtils.smootherstep(time, 5.4, 5.55);
    weights[0] = 1 - Math.abs(2 * curl - 1);
    weights[1] = Math.max(0, 2 * curl - 1);

    // 손목 기준에서 등받이를 따라 붙는 손바닥 중심까지의 오프셋을 고정한다.
    const wrist = hand.position;
    offset.set(0.12297, 0.0257, 0.08091).applyAxisAngle(UP, yaw);
    wrist.copy(grip).add(offset);
    offset
      .set(0.22, -0.41, -0.035)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    wrist.lerp(offset, 1 - contact);
    wrist.y += Math.sin(Math.PI * contact) * 0.135;
    hand.rotation.set(
      -0.43 * (1 - contact),
      yaw + 0.5 * (1 - contact) + 0.4 * release,
      -0.2 * (1 - contact),
      'YXZ',
    );

    // 두 뼈 IK. 팔꿈치는 손목과 어깨가 만드는 축의 바깥쪽 아래로 접힌다.
    shoulder
      .set(0.148, -0.195, 0.037)
      .applyAxisAngle(UP, camera.rotation.y)
      .add(camera.position);
    arm.subVectors(wrist, shoulder);
    const distance = MathUtils.clamp(arm.length(), 0.06, ARM + FOREARM - 0.001);
    arm.normalize();
    const along = (ARM ** 2 - FOREARM ** 2 + distance ** 2) / (2 * distance);
    pole.set(0.43, -1, 0.08).applyAxisAngle(UP, camera.rotation.y);
    pole.addScaledVector(arm, -pole.dot(arm)).normalize();
    elbow
      .copy(shoulder)
      .addScaledVector(arm, along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, ARM ** 2 - along ** 2)));
    sleeve.fit(wrist, hand.quaternion, elbow, shoulder);
  }
  return { group, update };
}
