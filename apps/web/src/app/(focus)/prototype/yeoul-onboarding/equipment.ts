import { type Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// tevy v1 (CC0) · https://tevy.dev/models/office-chair · https://tevy.dev/models/desktop-monitor
// 의자 회전축은 seat에 남기고 모니터는 표시 면 중심이 원점, 정면이 +Z가 되도록 가공했다.
// 두 GLB에 WebP 재질을 내장해 재생 중 외부 텍스처나 변환기를 요청하지 않는다.
export async function loadEquipment(): Promise<{
  chair: Group;
  monitor: Group;
}> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [chair, monitor] = await Promise.all([
    loader.loadAsync('/yeoul-onboarding/office-chair.glb'),
    loader.loadAsync('/yeoul-onboarding/desktop-monitor.glb'),
  ]);

  // GLTFLoader가 생성한 ImageBitmap은 Texture.dispose()와 별도로 닫아야 한다.
  const maps = new Set<Texture>();
  for (const scene of [chair.scene, monitor.scene]) {
    scene.traverse((object) => {
      if (!(
        object instanceof Mesh &&
        object.material instanceof MeshStandardMaterial
      )) {
        return;
      }
      const { map, normalMap, roughnessMap } = object.material;
      for (const texture of [map, normalMap, roughnessMap]) {
        if (texture) {
          maps.add(texture);
        }
      }
    });
  }
  for (const texture of maps) {
    texture.anisotropy = 4;
    const image: unknown = texture.image;
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
      texture.addEventListener('dispose', () => image.close());
    }
  }
  return { chair: chair.scene, monitor: monitor.scene };
}
