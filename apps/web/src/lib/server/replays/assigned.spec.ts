import { expect, test, vi } from 'vitest';
import { checkAdmin } from '../require-admin';
import { assignedCases, completedExamples } from './assigned';

vi.mock('../require-admin', () => ({ checkAdmin: vi.fn() }));
vi.mock('@/lib/practice-catalog', () => ({
  getProblem: async () => ({
    title: '대학교 수강신청 시스템',
    client: '무신사',
    job: '백엔드',
  }),
}));

test('관리자에게만 완료한 공개 풀이와 직접 열기 권한을 제공한다', async () => {
  const check = vi.mocked(checkAdmin);
  check.mockResolvedValue(false);
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('SPHINX_SQLITE_PATH', 'local-example');
  vi.stubEnv('LOCAL_REPLAY_OWNER', 'member');
  try {
    expect(await assignedCases('member')).toEqual([]);
  } finally {
    vi.unstubAllEnvs();
  }
  expect(await completedExamples('member')).toEqual([]);
  expect(await assignedCases('member')).toEqual([]);
  check.mockResolvedValue(true);
  expect(await completedExamples('operator')).toMatchObject([
    { href: '/problems/musinsa/result?case=M12', score: 74.67, maximum: 120 },
  ]);
  expect(check).toHaveBeenLastCalledWith('operator');
  check.mockResolvedValue(false);
  expect(await assignedCases('operator')).toEqual([]);
});
