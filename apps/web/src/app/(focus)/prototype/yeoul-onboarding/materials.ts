import type { Finishes } from './finishes';
import {
  CanvasTexture,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  Group,
  Mesh,
  SRGBColorSpace,
  Texture,
} from 'three';

export function paint(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('시험장 표면 생성 실패');
  }
  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function surface(color: string, map?: Texture): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, map: map ?? null, roughness: 0.76 });
}

export function createMaterials(tide: Texture) {
  tide.colorSpace = SRGBColorSpace;
  const shade = paint(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#090c15df');
    gradient.addColorStop(0.51, '#0e12219e');
    gradient.addColorStop(1, '#10122500');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
  const glow = new MeshBasicMaterial();
  glow.color.setRGB(2.1, 2.04, 1.89);
  return {
    glow,
    metal: new MeshStandardMaterial({
      color: '#bbc0c4',
      metalness: 0.24,
      roughness: 0.36,
    }),
    legs: surface('#72777b'),
    rim: surface('#323639'),
    black: surface('#16171a'),
    white: surface('#f0efe9'),

    standby: new MeshBasicMaterial({ color: '#8296bc', map: tide }),
    shade: new MeshBasicMaterial({
      map: shade,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

function ceilingTiles() {
  const tile = paint(256, 256, (ctx) => {
    ctx.fillStyle = '#d6d3c9';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#858481';
    ctx.fillRect(2, 2, 252, 252);
    ctx.fillStyle = '#f4f4f1';
    ctx.fillRect(3, 3, 250, 250);
    for (let i = 0; i < 3400; i++) {
      ctx.fillStyle = '#5d5c5b33';
      ctx.fillRect((i * 41.13) % 256, (i * i * 1.28) % 256, 1, 1);
    }
  });
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.repeat.set(8, 16);
  return tile;
}

// Cycles에서 직접광과 간접광을 함께 구워 뒀다. 실시간 조명은 반사와 움직이는 물체의 그림자만 보탠다.
export function applyBakedLight(
  room: Group,
  finishes: Finishes,
  atlas: Texture,
): void {
  atlas.colorSpace = SRGBColorSpace;
  atlas.flipY = false;
  atlas.channel = 1;
  atlas.anisotropy = 4;
  const back = finishes.felt.clone();
  back.color.set('#c6cbd4');
  const door = finishes.wood.clone();
  door.color.set('#ab9d93');
  if (door.map) {
    door.map = door.map.clone();
    door.map.center.set(0.5, 0.5);
    door.map.rotation = Math.PI / 2;
  }
  const surfaces = new Map([
    ['back', back],
    ['felt', finishes.felt],
    ['wood', finishes.wood],
    ['door', door],
    ['carpet', finishes.carpet],
  ]);
  room.traverse((mesh) => {
    if (!(
      mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial
    )) {
      return;
    }
    const material = surfaces.get(mesh.material.name) ?? mesh.material;
    if (material.name === 'ceiling') {
      material.map = ceilingTiles();
    }
    material.lightMap = atlas;
    material.lightMapIntensity = material === finishes.wood ? 2.07 : 1.68;
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <shadowmap_pars_fragment>',
          '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          reflectedLight.directDiffuse = vec3(0.);
          reflectedLight.indirectDiffuse = diffuseColor.rgb * (lightMapIrradiance / (0.97 + 0.24 * lightMapIrradiance)) * mix(0.58,1.,getShadowMask());
          // 창문과 화면에서 나는 반사광은 고개를 움직일 때 상판을 따라 움직인다.
          vec3 R = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir,normal),viewMatrix);
          float windowGlint = smoothstep(.48,.94,-R.x) * smoothstep(.0,.32,R.y);
          float polish = pow(1.-roughnessFactor,3.);
          reflectedLight.directSpecular *= 0.67;
          reflectedLight.directSpecular += polish * (vec3(.09,.13,.18)*windowGlint+vec3(.05,.09,.2)*max(R.x,0.));`,
        );
    };
    mesh.material = material;
    mesh.receiveShadow = true;
  });
}
