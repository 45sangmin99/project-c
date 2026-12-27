import { expect, test, vi } from 'vitest';
import { checkPlaygroundStorage } from '../../../../lib/server/identity-storage';
import { GET } from './route';

vi.mock('../../../../lib/server/identity-storage', () => ({
  checkPlaygroundStorage: vi.fn(),
}));

test('SQLite 연결이 확인될 때만 준비 완료를 반환하고 내부 경로를 노출하지 않는다', async () => {
  const check = vi.mocked(checkPlaygroundStorage);
  check.mockReturnValueOnce(false);
  expect(GET().status).toBe(404);
  check.mockImplementationOnce(() => {
    throw new Error('sensitive database path');
  });
  const closed = GET();
  expect(closed.status).toBe(503);
  expect(await closed.text()).toBe('');
  check.mockReturnValueOnce(true);
  const ok = GET();
  expect(ok.headers.get('Cache-Control')).toBe('no-store');
  expect(await ok.text()).toBe('ok');
});
