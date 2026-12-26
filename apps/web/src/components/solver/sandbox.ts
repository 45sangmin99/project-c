import { z } from 'zod';
import pilot from '@/lib/sandbox-target.json';

// The web build sets the destination. Never take an API address from the invitation.
const TEST_ORIGIN = process.env.NEXT_PUBLIC_SANDBOX_ORIGIN;
const TARGET = TEST_ORIGIN ?? pilot.origin;
const STORAGE = 'sphinx:workspace-session';
const KEY = z.string().regex(/^[\w-]{43}$/);
const ERRORS: Readonly<Record<number, string>> = {
  400: '문제 또는 구현 언어를 확인해 주세요.',
  401: '초대 코드가 만료되었거나 이미 사용되었습니다. 새 코드로 인증해 주세요.',
  409: '작업 공간을 모두 사용 중이거나 다른 문제를 이미 열었습니다. 기존 공간은 유지됩니다.',
  410: '작업 시간이 끝났습니다. 저장한 제출 기록을 확인해 주세요.',
  412: '확인한 뒤 파일이 바뀌었습니다. 제출 파일을 다시 확인해 주세요.',
  422: '파일을 저장하지 못했습니다. 비밀 정보, 바이너리, 300개 또는 2MB를 넘는 파일을 확인해 주세요.',
  507: '원본을 복구용으로 보관했습니다. 테스트 관리자에게 문의해 주세요.',
  429: '요청이 많습니다. 잠시 후 다시 시도해 주세요.',
};

export function sandboxOrigin(): string {
  const parsed = z.url({ protocol: /^https$/ }).safeParse(TARGET);
  if (
    (!TEST_ORIGIN && Date.now() >= pilot.expiresAt) ||
    !parsed.success ||
    new URL(parsed.data).origin !== TARGET
  ) {
    throw new Error(
      '현재 작업 서버를 운영하지 않습니다. 운영 시간에 다시 시도해 주세요.',
    );
  }
  return TARGET;
}

export function sessionKey(): string | null {
  try {
    const value = sessionStorage.getItem(STORAGE);
    return KEY.safeParse(value).success ? value : null;
  } catch {
    return null;
  }
}

export function leaveSandbox(): void {
  sessionStorage.removeItem(STORAGE);
}

export async function sandboxRequest<T>(
  action:
    'redeem' | 'start' | 'status' | 'ticket' | 'preview' | 'confirm' | 'end',
  body: Record<string, string>,
  schema: z.ZodType<T>,
): Promise<T> {
  const key = sessionKey();
  if (action !== 'redeem' && !key) throw new Error(ERRORS[401]);
  const response = await fetch(sandboxOrigin() + '/session/' + action, {
    method: 'POST',
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: {
      'Content-Type': 'application/json',
      ...(key && action !== 'redeem' ? { Authorization: 'Bearer ' + key } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(100000),
  }).catch(() => {
    throw new Error(
      '작업 서버에 연결하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
    );
  });
  if (!response.ok)
    throw new Error(
      ERRORS[response.status] ??
        '작업 서버의 응답을 확인하지 못했습니다. 다시 시도해 주세요.',
    );
  return schema.parse(await response.json());
}

export async function redeemInvitation(code: string): Promise<void> {
  if (sessionKey()) throw new Error('이 탭에 이미 연결한 초대가 있습니다.');
  sessionStorage.setItem(STORAGE, '');
  const result = await sandboxRequest(
    'redeem',
    { code: code.trim() },
    z.object({ key: KEY }),
  );
  sessionStorage.setItem(STORAGE, result.key);
}

export const ROOM = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  started: z.number(),
  deadline: z.number(),
  idle: z.number(),
  online: z.boolean(),
  problem: z.string(),
  language: z.string(),
});

export const PREVIEW = z.object({
  files: z.array(z.object({ name: z.string(), text: z.string() })).max(300),
  version: z.string().regex(/^[a-f0-9]{64}$/),
  problem: z.string(),
  submittedAt: z.number(),
  usedSeconds: z.number().nonnegative(),
});

export const TICKET = z.object({ ticket: KEY });
export const CONFIRMED = z.object({ closed: z.literal(true) });
