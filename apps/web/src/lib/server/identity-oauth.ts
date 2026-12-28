import 'server-only';
import * as oauth from 'oauth4webapi';
import { z } from 'zod';
import type { IdentityProfile } from '@project-c/database';
import type { OAuthClient, Provider } from './identity-config';

const servers = {
  google: {
    issuer: 'https://accounts.google.com',
    authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    token_endpoint: 'https://oauth2.googleapis.com/token',
    jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
  },
  github: {
    // 로그인 결과의 iss와 같아야 한다. https://github.com/.well-known/oauth-authorization-server/login/oauth
    issuer: 'https://github.com/login/oauth',
    authorization_endpoint: 'https://github.com/login/oauth/authorize',
    token_endpoint: 'https://github.com/login/oauth/access_token',
  },
} satisfies Record<Provider, oauth.AuthorizationServer>;

const flowSchema = z.object({
  provider: z.enum(['google', 'github']),
  state: z.string().min(32),
  verifier: z.string().min(43),
  nonce: z.string().min(32),
  returnTo: z.string().max(1024),
  expiresAt: z.int(),
});
export const FLOW_SECONDS = 600;
type LoginFlow = z.infer<typeof flowSchema>;

export async function beginOAuth(
  client: OAuthClient,
  returnTo: string,
): Promise<{ url: URL; cookie: string }> {
  const flow: LoginFlow = {
    provider: client.provider,
    state: oauth.generateRandomState(),
    verifier: oauth.generateRandomCodeVerifier(),
    nonce: oauth.generateRandomNonce(),
    returnTo,
    expiresAt: Date.now() + FLOW_SECONDS * 1000,
  };
  const url = new URL(servers[client.provider].authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: client.redirectUri,
    response_type: 'code',
    state: flow.state,
    code_challenge_method: 'S256',
    code_challenge: await oauth.calculatePKCECodeChallenge(flow.verifier),
    scope: client.provider === 'google' ? 'openid profile' : '',
  }).toString();
  if (client.provider === 'google') {
    url.searchParams.set('nonce', flow.nonce);
  }
  return {
    url,
    cookie: Buffer.from(JSON.stringify(flow)).toString('base64url'),
  };
}

const googleProfile = z.object({
  sub: z.string().min(1).max(255),
  name: z.string().optional(),
});
const githubProfile = z.object({
  id: z.int().positive(),
  login: z.string().min(1),
  name: z.string().nullish(),
});
const requestOptions = {
  signal: () => AbortSignal.timeout(8000),
  [oauth.customFetch]: (url: string, options: RequestInit) =>
    fetch(url, { ...options, cache: 'no-store', redirect: 'error' }),
};

/** 로그인에 실패한 이유. 인증 코드와 토큰, DB에 넣은 값이 섞이지 않게 정해진 문구와 오류 번호만 고른다. */
export function describeLoginFailure(error: unknown): string {
  if (error instanceof oauth.OperationProcessingError) {
    return error.message;
  }
  if (
    error instanceof oauth.ResponseBodyError ||
    error instanceof oauth.AuthorizationResponseError
  ) {
    return `${error.message}: ${JSON.stringify(error.error.slice(0, 80))}`;
  }
  if (!(error instanceof Error)) {
    return '알 수 없는 오류';
  }
  const { cause } = error;
  const code =
    cause instanceof Error && 'code' in cause ? ` ${String(cause.code)}` : '';
  return error.name + code;
}

export async function finishOAuth(
  client: OAuthClient,
  params: URLSearchParams,
  cookie: string,
): Promise<{ profile: IdentityProfile; returnTo: string }> {
  const flow = flowSchema.parse(
    JSON.parse(Buffer.from(cookie, 'base64url').toString('utf8')),
  );
  const { provider } = client;
  if (flow.provider !== provider || flow.expiresAt <= Date.now()) {
    throw new Error('로그인 요청이 만료되었거나 일치하지 않습니다.');
  }
  const server = servers[provider];
  const application = { client_id: client.id };
  const validated = oauth.validateAuthResponse(
    server,
    application,
    params,
    flow.state,
  );
  const response = await oauth.authorizationCodeGrantRequest(
    server,
    application,
    oauth.ClientSecretPost(client.secret),
    validated,
    client.redirectUri,
    flow.verifier,
    requestOptions,
  );
  const tokens = await oauth.processAuthorizationCodeResponse(
    server,
    application,
    response,
    provider === 'google'
      ? { requireIdToken: true, expectedNonce: flow.nonce }
      : {},
  );
  const { returnTo } = flow;
  if (provider === 'google') {
    await oauth.validateApplicationLevelSignature(
      server,
      response,
      requestOptions,
    );
    const account = googleProfile.parse(
      oauth.getValidatedIdTokenClaims(tokens),
    );
    const name = account.name?.trim().slice(0, 80) || 'Google 회원';
    return { profile: { provider, subject: account.sub, name }, returnTo };
  }
  const profile = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Sphinx',
      Authorization: 'Bearer ' + tokens.access_token,
    },
    signal: requestOptions.signal(),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!profile.ok) {
    throw new Error('GitHub 사용자를 확인하지 못했습니다.');
  }
  const account = githubProfile.parse(await profile.json());
  const name = (account.name?.trim() || account.login).slice(0, 80);
  return { profile: { provider, subject: String(account.id), name }, returnTo };
}
