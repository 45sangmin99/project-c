import { isAdmin } from '@project-c/database';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { currentUser } from './identity';
import { getIdentityConfig, type IdentityConfig } from './identity-config';
import { requireAdmin } from './require-admin';

vi.mock('server-only', () => ({}));
vi.mock('@project-c/database', () => ({
  isAdmin: vi.fn(),
  TEST_ADMIN_ID: 'test-admin',
}));
vi.mock('./identity', () => ({
  currentUser: vi.fn(),
  getDatabase: () => ({}),
}));
vi.mock('./identity-config', () => ({ getIdentityConfig: vi.fn() }));
vi.mock('next/server', () => ({ connection: async () => undefined }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
  redirect: (href: string) => {
    throw new Error(href);
  },
}));

const user = { id: 'user', name: '테스터' };

beforeEach(() => {
  vi.mocked(getIdentityConfig).mockReturnValue({} as IdentityConfig);
  vi.mocked(currentUser).mockResolvedValue(user);
  vi.mocked(isAdmin).mockResolvedValue(false);
});
afterEach(() => {
  vi.clearAllMocks();
});

const open = () => requireAdmin('/operator/overview');

test('관리자만 통과시키고, 다른 회원에게는 없는 화면으로 답한다', async () => {
  await expect(open()).rejects.toThrow('404');
  vi.mocked(isAdmin).mockResolvedValue(true);
  await expect(open()).resolves.toEqual({ isTest: false });
  expect(isAdmin).toHaveBeenLastCalledWith({}, user.id);
});

test('로그인하지 않았으면 로그인으로 보내고, 로그인을 켜지 않은 서버에서는 열지 않는다', async () => {
  vi.mocked(currentUser).mockResolvedValue(null);
  await expect(open()).rejects.toThrow('/login?next=%2Foperator%2Foverview');
  vi.mocked(getIdentityConfig).mockReturnValue(null);
  await expect(open()).rejects.toThrow('404');
  expect(isAdmin).not.toHaveBeenCalled();
});
