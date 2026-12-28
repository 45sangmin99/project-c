import { afterEach, expect, test, vi } from 'vitest';
import { currentUser } from './identity';
import { status } from './identity-routes';
import { checkAdmin } from './require-admin';

vi.mock('server-only', () => ({}));
vi.mock('./identity', () => ({ currentUser: vi.fn() }));
vi.mock('./identity-config', () => ({
  getIdentityConfig: () => ({ clients: [] }),
}));
vi.mock('./require-admin', () => ({ checkAdmin: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
});

const read = async (): Promise<unknown> => (await status()).json();

test('관리자에게만 운영 메뉴를 알리고, DB가 끊겨도 로그인한 것으로 보여 준다', async () => {
  const user = { id: 'user', name: '테스터' };
  vi.mocked(currentUser).mockResolvedValue(user);
  vi.mocked(checkAdmin).mockResolvedValue(true);
  expect(await read()).toMatchObject({ user, isAdmin: true });
  vi.mocked(checkAdmin).mockResolvedValue(false);
  expect(await read()).toMatchObject({ user, isAdmin: false });

  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(checkAdmin).mockRejectedValue(new Error('연결 실패'));
  expect(await read()).toMatchObject({ user, isAdmin: false });
});
