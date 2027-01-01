import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import {
  ACCESS_COOKIE_SUFFIX,
  LOCAL_COOKIE_PREFIX,
  SECURE_COOKIE_PREFIX,
} from '@project-c/contracts';
import {
  workspaceGuests as guests,
  workspaces as w,
} from '@project-c/database';
import { parseCookie } from 'cookie';
import { and, eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { WorkspaceConfig } from './workspace-config.js';
import { fail, hash } from './workspace-policy.js';
import { liveTrial, WorkspaceStore } from './workspace-store.js';
import { z } from 'zod';

export interface TrialRequest extends Request {
  trialBrowser?: string;
  trialOwner: { guestId: string };
}

function settings(config: WorkspaceConfig) {
  const secure = config.origin.startsWith('https:');
  return {
    name: (secure ? SECURE_COOKIE_PREFIX : LOCAL_COOKIE_PREFIX) + 'trial',
    secure,
  };
}

export function browserHash(
  request: IncomingMessage,
  config: WorkspaceConfig,
): string | undefined {
  const cookies = parseCookie(request.headers.cookie ?? '');
  for (const prefix of [SECURE_COOKIE_PREFIX, LOCAL_COOKIE_PREFIX]) {
    if (cookies[prefix + ACCESS_COOKIE_SUFFIX] || cookies[prefix + 'session']) {
      fail('MEMBER', '로그인한 상태에서는 회원 응시를 이용해 주세요.', 403);
    }
  }
  const token = cookies[settings(config).name];
  return token && /^[\w-]{43}$/.test(token) ? hash(token) : undefined;
}

export function setGuestCookie(
  response: Response,
  config: WorkspaceConfig,
  remove = false,
): void {
  const { name, secure } = settings(config);
  const options = {
    secure,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  } as const;
  if (remove) {
    response.clearCookie(name, options);
  } else {
    response.cookie(name, randomBytes(32).toString('base64url'), {
      ...options,
      maxAge: 365 * 86400000,
    });
  }
}

export async function guestOwner(
  store: WorkspaceStore,
  browser: string | undefined,
  id: string,
): Promise<{ guestId: string }> {
  if (browser) {
    const [owner] = await store.db
      .select({ guestId: guests.id })
      .from(guests)
      .innerJoin(w, eq(w.guestId, guests.id))
      .where(and(eq(w.id, id), eq(guests.browserHash, browser), liveTrial()));
    if (owner) return owner;
  }
  fail(
    'FORBIDDEN',
    '체험을 시작한 브라우저에서 보관 기한 안에 열어 주세요.',
    403,
  );
}

@Injectable()
export class GuestAccess implements CanActivate {
  constructor(
    private readonly config: WorkspaceConfig,
    private readonly store: WorkspaceStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<TrialRequest>();
    if (
      request.method !== 'GET' &&
      request.method !== 'HEAD' &&
      (request.headers.origin !== this.config.origin ||
        request.headers['x-sphinx-trial'] !== '1' ||
        !request.is('application/json'))
    ) {
      fail('ORIGIN', '체험 페이지를 다시 열어 주세요.', 403);
    }
    request.trialBrowser = browserHash(request, this.config);
    if (request.params.id !== undefined) {
      const id = z.uuid().safeParse(request.params.id);
      if (!id.success) fail('INPUT', '체험 주소를 확인해 주세요.', 400);
      request.trialOwner = await guestOwner(
        this.store,
        request.trialBrowser,
        id.data,
      );
    }
    return true;
  }
}
