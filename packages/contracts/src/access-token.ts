import { z } from 'zod';

// 웹이 개인 키로 서명해 쿠키에 넣고, API가 공개 키로 확인한다. 공개 키는 웹의 JWKS_PATH에서 받는다.

export const ACCESS_TOKEN_ALGORITHM = 'ES256';
export const ACCESS_TOKEN_ISSUER = 'sphinx-web';
export const ACCESS_TOKEN_AUDIENCE = 'sphinx';
/** 로그아웃해도 이미 준 토큰은 이만큼 더 쓸 수 있다. */
export const ACCESS_TOKEN_SECONDS = 15 * 60;
export const JWKS_PATH = '/api/auth/jwks';

/** HTTPS에서는 __Host-를 붙여 다른 하위 도메인이 같은 이름의 쿠키를 만들지 못하게 한다. */
export const SECURE_COOKIE_PREFIX = '__Host-sphinx-';
export const LOCAL_COOKIE_PREFIX = 'sphinx-';
/** 접두사 뒤에 붙는 이름 */
export const ACCESS_COOKIE_SUFFIX = 'access';

export const accessTokenClaimsSchema = z.object({
  /** 회원의 ID */
  sub: z.uuid(),
  /** 화면에 보여 줄 이름. 권한을 정하는 데 쓰지 않는다. */
  name: z.string(),
});
export type AccessTokenClaims = z.infer<typeof accessTokenClaimsSchema>;
