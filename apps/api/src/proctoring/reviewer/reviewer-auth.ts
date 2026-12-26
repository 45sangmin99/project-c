import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { CookieOptions, Request } from 'express';
import {
  accessCookieOptions,
  hashAccessToken,
  isSameHash,
  readCookie,
} from '../session-access.js';
import { readOrCreatePassword } from './reviewer-password.js';

/** git이 무시하는 폴더다. src와 dist 어느 쪽에서 실행해도 같은 곳을 가리킨다. */
const PASSWORD_PATH = fileURLToPath(
  new URL('../../../.local/reviewer-password', import.meta.url),
);
const LIFETIME_MS = 12 * 60 * 60 * 1000;
const FAILURE_WINDOW_MS = 60 * 1000;
const MAX_FAILURES = 5;

export const REVIEWER_COOKIE_NAME = 'proctoring_reviewer';
/** SameSite=Strict라서 다른 사이트가 담당자의 브라우저로 보낸 요청에는 붙지 않는다. */
export const reviewerCookieOptions: CookieOptions = {
  ...accessCookieOptions,
  maxAge: LIFETIME_MS,
};

export type LoginResult =
  | { readonly status: 'accepted'; readonly token: string }
  /** limited는 틀린 시도가 많아 맞는지 보지도 않은 것이다. */
  | { readonly status: 'wrong' | 'limited' };

/**
 * 담당자 계정이 생기기 전까지 비밀번호 하나로 담당자를 구별한다.
 * 쿠키는 만료 시각을 비밀번호로 서명한 값이다. 따로 저장하지 않아도 되고, 비밀번호를 바꾸면 모두 무효가 된다.
 */
@Injectable()
export class ReviewerAuth implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReviewerAuth.name);
  private password: string | undefined;
  /** 최근에 틀린 시각. 누가 틀렸는지 구별하지 않는다. */
  private failures: number[] = [];

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.readPassword();
      if (!process.env.REVIEWER_PASSWORD) {
        this.logger.log(
          `담당자 비밀번호는 이 파일에 있습니다: ${PASSWORD_PATH}`,
        );
      }
    } catch (error) {
      // 응시는 계속할 수 있게 API는 켠다. 담당자가 로그인할 때 다시 읽는다.
      this.logger.error(`담당자 비밀번호를 준비하지 못했습니다. ${error}`);
    }
  }

  async login(password: string): Promise<LoginResult> {
    const expected = await this.readPassword();
    const now = Date.now();
    this.failures = this.failures.filter(
      (failedAt) => now - failedAt < FAILURE_WINDOW_MS,
    );
    if (this.failures.length >= MAX_FAILURES) {
      return { status: 'limited' };
    }
    // 길이로도 짐작할 수 없게 해시끼리 비교한다.
    if (!isSameHash(hashAccessToken(password), hashAccessToken(expected))) {
      this.failures.push(now);
      return { status: 'wrong' };
    }
    return { status: 'accepted', token: await this.createToken() };
  }

  async createToken(): Promise<string> {
    const expiresAt = String(Date.now() + LIFETIME_MS);
    return `${expiresAt}.${sign(expiresAt, await this.readPassword())}`;
  }

  async isReviewer(request: Request): Promise<boolean> {
    const [expiresAt, signature] =
      readCookie(request, REVIEWER_COOKIE_NAME)?.split('.') ?? [];
    return (
      signature !== undefined &&
      isSameHash(signature, sign(expiresAt, await this.readPassword())) &&
      Number(expiresAt) > Date.now()
    );
  }

  private async readPassword(): Promise<string> {
    this.password ??=
      process.env.REVIEWER_PASSWORD ||
      (await readOrCreatePassword(PASSWORD_PATH));
    return this.password;
  }
}

function sign(expiresAt: string, password: string): string {
  return createHmac('sha256', password)
    .update(`reviewer:${expiresAt}`)
    .digest('hex');
}
