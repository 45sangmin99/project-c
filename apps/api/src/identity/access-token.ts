import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ACCESS_COOKIE_SUFFIX,
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  accessTokenClaimsSchema,
  LOCAL_COOKIE_PREFIX,
  SECURE_COOKIE_PREFIX,
} from '@project-c/contracts';
import { parseCookie } from 'cookie';
import type { IncomingMessage } from 'node:http';
import { errors, jwtVerify, type JWTVerifyGetKey } from 'jose';

/** 서명을 확인할 공개 키를 찾는 함수. 테스트에서는 다른 키로 바꾼다. */
export const ACCESS_TOKEN_KEYS = Symbol('ACCESS_TOKEN_KEYS');

export interface CurrentUser {
  readonly id: string;
}

@Injectable()
export class AccessTokenVerifier {
  private readonly logger = new Logger(AccessTokenVerifier.name);

  constructor(
    @Inject(ACCESS_TOKEN_KEYS) private readonly keys: JWTVerifyGetKey,
  ) {}

  /**
   * 쿠키의 토큰으로 회원을 찾는다. 토큰이 없거나, 만료됐거나, 서명이 틀리면 null이다.
   * 공개 키를 받지 못하면 로그인이 풀린 것으로 보이지 않게 503으로 실패한다.
   */
  async findUser(request: IncomingMessage): Promise<CurrentUser | null> {
    const session = await this.findSession(request);
    return session ? { id: session.id } : null;
  }

  /** 장시간 열린 연결도 웹의 로그인 갱신과 이용 정지를 따르도록 만료 시각을 함께 전달한다. */
  async findSession(
    request: IncomingMessage,
  ): Promise<(CurrentUser & { expiresAt: number }) | null> {
    const token = readToken(request);
    if (token === undefined) {
      return null;
    }
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        algorithms: [ACCESS_TOKEN_ALGORITHM],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        requiredClaims: ['exp', 'sub'],
      });
      const claims = accessTokenClaimsSchema.safeParse(payload);
      return claims.success && payload.exp !== undefined
        ? { id: claims.data.sub, expiresAt: payload.exp * 1000 }
        : null;
    } catch (error) {
      if (isInvalidToken(error)) {
        return null;
      }
      this.logger.error(`로그인을 확인할 공개 키를 받지 못했습니다. ${error}`);
      throw new ServiceUnavailableException();
    }
  }
}

function readToken(request: IncomingMessage): string | undefined {
  const cookies = parseCookie(request.headers.cookie ?? '');
  return (
    cookies[SECURE_COOKIE_PREFIX + ACCESS_COOKIE_SUFFIX] ??
    cookies[LOCAL_COOKIE_PREFIX + ACCESS_COOKIE_SUFFIX]
  );
}

function isInvalidToken(error: unknown): boolean {
  return (
    error instanceof errors.JWTClaimValidationFailed ||
    error instanceof errors.JWTExpired ||
    error instanceof errors.JWTInvalid ||
    error instanceof errors.JWSInvalid ||
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JOSEAlgNotAllowed ||
    error instanceof errors.JOSENotSupported ||
    error instanceof errors.JWKSNoMatchingKey
  );
}
