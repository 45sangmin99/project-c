import { createHmac } from 'node:crypto';

// Pod UID가 할당되기 전에 Secret을 만들 수 있어야 한다. UID는 토큰과 별도로 DB에서 검증한다.
export function collectorCredential(
  key: string,
  id: string,
  generation: number,
): string {
  return createHmac('sha256', key)
    .update(JSON.stringify(['k8s-sidecar', id, generation]))
    .digest('base64url');
}
