import { Global, Module } from '@nestjs/common';
import { JWKS_PATH } from '@project-c/contracts';
import { createRemoteJWKSet } from 'jose';
import { ACCESS_TOKEN_KEYS, AccessTokenVerifier } from './access-token.js';

const LOCAL_WEB_ORIGIN = 'http://127.0.0.1:3000';

/** 공개 키는 처음 확인할 때 받아 두고, 모르는 키로 서명한 토큰이 오면 다시 받는다. */
@Global()
@Module({
  providers: [
    {
      provide: ACCESS_TOKEN_KEYS,
      useFactory: () =>
        createRemoteJWKSet(
          new URL(JWKS_PATH, process.env.WEB_ORIGIN ?? LOCAL_WEB_ORIGIN),
        ),
    },
    AccessTokenVerifier,
  ],
  exports: [AccessTokenVerifier],
})
export class IdentityModule {}
