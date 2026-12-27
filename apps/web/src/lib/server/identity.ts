import 'server-only';
import { cookies } from 'next/headers';
import {
  findIdentityUser,
  issueIdentitySession,
  revokeIdentitySession,
  type IdentityProfile,
  type IdentityUser,
} from '@project-c/database';
import { getIdentityConfig, type IdentityConfig } from './identity-config';

import { getDatabase } from './identity-storage';
export { getDatabase };

export const SESSION_SECONDS = 60 * 60 * 4;

async function readSessionToken(config: IdentityConfig) {
  const value = (await cookies()).get(config.sessionCookie)?.value;
  return value && /^[\w-]{43}$/.test(value) ? value : undefined;
}

export async function currentUser(): Promise<IdentityUser | null> {
  const config = getIdentityConfig();
  if (!config) {
    return null;
  }
  const token = await readSessionToken(config);
  if (!token) {
    return null;
  }
  return findIdentityUser(getDatabase(config), token);
}

export async function startSession(
  config: IdentityConfig,
  profile: IdentityProfile,
): Promise<string> {
  const previousToken = await readSessionToken(config);
  return issueIdentitySession(getDatabase(config), {
    profile,
    previousToken,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
}

export async function endSession(config: IdentityConfig): Promise<void> {
  const token = await readSessionToken(config);
  if (token) {
    await revokeIdentitySession(getDatabase(config), token);
  }
}
