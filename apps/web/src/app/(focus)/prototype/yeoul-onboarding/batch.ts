import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 움직이지 않는 물체를 재질별로 합친 뒤 복제한다. 좌석 단위로 시야 밖을 제외할 수 있다.
export function batch(group: Group): Group {
  const parts = new Map<Material, BufferGeometry[]>();
  group.updateMatrixWorld();
  group.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) {
      return;
    }
    const geometries = parts.get(mesh.material) ?? [];
    const geometry: BufferGeometry = mesh.geometry;
    const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    copy.applyMatrix4(mesh.matrixWorld);
    geometries.push(copy);
    parts.set(mesh.material, geometries);
  });
  const result = new Group();
  for (const [material, geometries] of parts) {
    const geometry = mergeGeometries(geometries);
    if (!geometry) {
      throw new Error('좌석 조립 실패');
    }
    result.add(new Mesh(geometry, material));
  }
  return result;
}
