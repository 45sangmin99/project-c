import { generateKeyPairSync } from 'node:crypto';

/** 테스트마다 새로 만드는 AUTH_JWT_PRIVATE_KEY */
export function createSigningKey(): string {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return JSON.stringify(privateKey.export({ format: 'jwk' }));
}
