import {
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
} from 'three';

export interface Finishes {
  readonly wood: MeshStandardMaterial;
  readonly carpet: MeshStandardMaterial;
  readonly felt: MeshStandardMaterial;
}

interface Surface {
  readonly name: 'oak' | 'carpet' | 'felt';
  readonly repeat: [number, number];
  readonly relief: number;
  readonly roughness: number;
}

// CC0 · Jenelle van Heerden https://polyhaven.com/a/white_oak_veneer
// CC0 · ambientCG https://ambientcg.com/a/Carpet001 · https://ambientcg.com/a/Fabric034
// 나뭇결과 카펫 타일을 회전할 때 OpenGL 노멀의 XY 방향도 함께 돌려 저장했다.
async function loadSurface({ name, repeat, relief, roughness }: Surface) {
  const loader = new TextureLoader();
  const base = '/yeoul-onboarding/finishes/' + name;
  const [map, normalMap, roughnessMap] = await Promise.all([
    loader.loadAsync(base + '.webp'),
    loader.loadAsync(base + '-normal.webp'),
    loader.loadAsync(base + '-rough.webp'),
  ]);
  map.colorSpace = SRGBColorSpace;
  for (const texture of [map, normalMap, roughnessMap]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(...repeat);
    texture.anisotropy = 4;
  }
  return new MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new Vector2(relief, relief),
    roughnessMap,
    roughness,
  });
}

export async function loadFinishes(): Promise<Finishes> {
  // 상판 한 장, 50cm 타일 2×2 묶음, 너비 50cm 펠트를 기준으로 반복한다.
  const [wood, carpet, felt] = await Promise.all([
    loadSurface({ name: 'oak', repeat: [1, 1], relief: 0.48, roughness: 0.68 }),
    loadSurface({
      name: 'carpet',
      repeat: [5, 10],
      relief: 0.48,
      roughness: 1,
    }),
    loadSurface({ name: 'felt', repeat: [2, 2.8], relief: 0.65, roughness: 1 }),
  ]);
  return { wood, carpet, felt };
}
