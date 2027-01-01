import { randomBytes } from 'node:crypto';

/** 짐작할 수 없는 응시 링크의 값 */
export function createInviteToken(): string {
  return randomBytes(24).toString('base64url');
}
