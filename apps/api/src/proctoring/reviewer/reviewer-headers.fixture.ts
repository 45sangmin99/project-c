import type { INestApplication } from '@nestjs/common';
import { REVIEWER_COOKIE_NAME, ReviewerAuth } from './reviewer-auth.js';

/** 담당자로 로그인한 브라우저의 쿠키. 로그인은 reviewer.db.spec.ts에서 확인한다. */
export async function createReviewerHeaders(
  app: INestApplication,
): Promise<{ readonly cookie: string }> {
  const token = await app.get(ReviewerAuth).createToken();
  return { cookie: `${REVIEWER_COOKIE_NAME}=${token}` };
}
