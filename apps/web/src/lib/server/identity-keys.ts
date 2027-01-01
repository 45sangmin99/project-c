import 'server-only';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { ACCESS_TOKEN_ALGORITHM } from '@project-c/contracts';
import { z } from 'zod';

/** 토큰에 서명하는 P-256 개인 키. JWK 형식이다. */
const privateJwkSchema = z.object({
  kty: z.literal('EC'),
  crv: z.literal('P-256'),
  x: z.string().min(1),
  y: z.string().min(1),
  d: z.string().min(1),
});
export type PrivateJwk = z.infer<typeof privateJwkSchema>;
export type PublicJwk = Omit<PrivateJwk, 'd'> & {
  readonly alg: string;
  readonly use: 'sig';
};

export function parsePrivateJwk(text: string | undefined): PrivateJwk | null {
  try {
    return privateJwkSchema.parse(JSON.parse(text ?? ''));
  } catch {
    return null;
  }
}

/** 보낼 값을 하나씩 적어 개인 키의 d가 함께 나가지 않게 한다. */
export function toPublicJwk({ kty, crv, x, y }: PrivateJwk): PublicJwk {
  return { kty, crv, x, y, alg: ACCESS_TOKEN_ALGORITHM, use: 'sig' };
}

/** 로컬 개발에서만 쓴다. git이 무시하는 폴더에 한 번 만들고 계속 쓴다. */
export function readOrCreateLocalJwk(): PrivateJwk {
  const path = join(process.cwd(), '.local', 'auth-key.json');
  try {
    return readLocalJwk(path);
  } catch {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    mkdirSync(dirname(path), { recursive: true });
    try {
      // 프록시와 화면이 동시에 만들어도 먼저 만든 것을 함께 쓴다.
      writeFileSync(
        path,
        JSON.stringify(privateKey.export({ format: 'jwk' })),
        {
          flag: 'wx',
          mode: 0o600,
        },
      );
    } catch {
      // 다른 쪽이 먼저 만들었다.
    }
    return readLocalJwk(path);
  }
}

function readLocalJwk(path: string): PrivateJwk {
  return privateJwkSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
}
