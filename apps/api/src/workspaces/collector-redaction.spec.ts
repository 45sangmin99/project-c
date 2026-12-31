import { afterEach, expect, test, vi } from 'vitest';
import { CollectorController } from './collector.controller.js';
import type { WorkspaceEvents } from './workspace-events.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function setup(edits: { name: string; text: string }[] = []) {
  const app = new CollectorController(
    {
      collector: async () => ({
        provider: 'raon',
        state: 'RUNNING',
        startedAt: new Date(),
        deadlineAt: new Date(Date.now() + 60000),
      }),
    } as unknown as WorkspaceStore,
    {} as WorkspaceStorage,
    {} as WorkspaceEvents,
  );
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', 'local-test-only');
  const bodies: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => {
    bodies.push(String(options.body));
    const content = JSON.stringify({
      reply: '테스트 완료 010-1234-5678',
      edits,
    });
    return new Response(
      'data: ' +
        JSON.stringify({
          choices: [{ delta: { content }, finish_reason: 'stop' }],
        }) +
        '\n\ndata: [DONE]\n',
    );
  });
  const ask = (
    question = 'JWT 인증 코드 확인, 문의 demo@example.org',
    name = 'task.py',
  ) =>
    app.ide(
      'attempt',
      {},
      {
        question,
        history: [
          { role: 'user', content: '도움 token=canary' },
          { role: 'assistant', content: 'Bearer canary' },
        ],
        files: [
          { name, text: 'MAX_CREDITS=18\n# test@example.org', editable: true },
          { name: 'test.py', text: 'assert 1', editable: true },
        ],
      },
    );
  return { ask, bodies };
}

test('API에 직접 들어온 원문도 실제 라온 요청 본문과 응답에서 부분 마스킹한다', async () => {
  const { ask, bodies } = setup();
  expect(await ask()).toEqual({ reply: '테스트 완료 [가림]', edits: [] });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).not.toMatch(/canary|example.org|local-test-only/);
  expect(bodies[0]).toContain('도움 [가림]');
  expect(bodies[0]).toContain('JWT 인증 코드 확인, 문의 [가림]');
  expect(bodies[0]).toContain('MAX_CREDITS=18');
  expect(bodies[0]).toContain('\\"editable\\":false');
  expect(bodies[0]).toContain('\\"editable\\":true');
});

test('민감한 값만 있는 요청과 보호 경로를 전송하지 않고, 가린 파일 수정도 거부한다', async () => {
  const { ask, bodies } = setup([{ name: 'task.py', text: 'replace' }]);
  await expect(ask('password=canary')).rejects.toMatchObject({ status: 400 });
  await expect(ask('규칙 확인', '.env')).rejects.toMatchObject({ status: 400 });
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', undefined);
  await expect(ask()).rejects.toMatchObject({ status: 503 });
  expect(bodies).toHaveLength(0);
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  await expect(ask()).rejects.toMatchObject({ status: 422 });
  await expect(
    setup([{ name: 'new.py', text: '[가림]' }]).ask(),
  ).rejects.toMatchObject({ status: 422 });
});
