import { afterEach, expect, test, vi } from 'vitest';
import { usesWorkspace } from './practice-environment';
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ connection: async () => undefined }));
afterEach(() => {
  vi.unstubAllEnvs();
});
test('온라인 환경을 끄면 공개 문제와 서버 목록 모두 열리지 않는다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'false');
  vi.stubEnv('WORKSPACE_PROBLEMS', '{"musinsa":{}}');
  expect(await usesWorkspace('musinsa', { workspace: true })).toBe(false);
  expect(await usesWorkspace('musinsa')).toBe(false);
});
test('서버에 연결된 문제만 응시할 수 있다', async () => {
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  vi.stubEnv('WORKSPACE_PROBLEMS', '{"musinsa":{}}');
  expect(await usesWorkspace('musinsa', { workspace: true })).toBe(true);
  expect(await usesWorkspace('musinsa', { workspace: false })).toBe(false);
  expect(await usesWorkspace('musinsa')).toBe(true);
  expect(await usesWorkspace('missing')).toBe(false);
});
