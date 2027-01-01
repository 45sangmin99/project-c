import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { requireTrial } from './trial-access';
import { fetchApi } from './api';

vi.mock('server-only', () => ({}));
const cookies = vi.hoisted(() => vi.fn());
vi.mock('next/headers', () => ({ cookies }));
vi.mock('./identity-config', () => ({
  getIdentityConfig: () => ({
    accessCookie: '__Host-sphinx-access',
    sessionCookie: '__Host-sphinx-session',
    cookieOptions: { secure: true },
  }),
}));

const id = 'aa3da797-2e49-4b2c-8d3a-6904def6f179';
const token = '__Host-sphinx-trial=' + 't'.repeat(43);
function session(cookie: string) {
  const request = new NextRequest('https://example.org/', {
    headers: { cookie },
  });
  cookies.mockResolvedValue(request.cookies);
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('체험 결과와 복기 파일은 체험 쿠키만 보내고 회원 요청에는 체험 쿠키를 보내지 않는다', async () => {
  vi.stubEnv('API_ORIGIN', 'http://api:4000');
  const send = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json({}));
  vi.stubGlobal('fetch', send);
  session(token + '; __Host-sphinx-guest=1; other=private');
  await fetchApi('/v1/attempts/trial/' + id + '/submission?path=index.ts');
  session(
    token + '; __Host-sphinx-access=member; __Host-sphinx-session=private',
  );
  await fetchApi('/v1/attempts/' + id);
  expect(
    send.mock.calls.map(([url, init]) => [
      url,
      new Headers(init?.headers).get('cookie'),
      init?.cache,
    ]),
  ).toEqual([
    [
      'http://api:4000/api/v1/attempts/trial/' +
        id +
        '/submission?path=index.ts',
      token,
      'no-store',
    ],
    [
      'http://api:4000/api/v1/attempts/' + id,
      '__Host-sphinx-access=member',
      'no-store',
    ],
  ]);
});

it('로그인 중이거나 다른 브라우저에 있는 응시라면 화면을 만들지 않는다', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', send);
  session(token + '; __Host-sphinx-session=member');
  await expect(requireTrial('wishket', id)).rejects.toMatchObject({
    digest: expect.stringContaining('404'),
  });
  expect(send).not.toHaveBeenCalled();
  session(token);
  await expect(requireTrial('wishket', id)).rejects.toMatchObject({
    digest: expect.stringContaining('404'),
  });
  expect(send).toHaveBeenCalledTimes(1);
});
