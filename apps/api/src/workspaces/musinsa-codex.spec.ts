import { afterEach, expect, test, vi } from 'vitest';
import { workspaceCreate, MUSINSA_CODEX } from '@project-c/contracts';
import { fixture } from './pod.fixture.js';
import {
  checkPlanning,
  codexModels,
  planningInput,
  planWithCodex,
} from './musinsa-codex.js';
import type { Attempt } from './workspace-policy.js';
import type { WorkspaceStore } from './workspace-store.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function setup() {
  const { config, task } = fixture('api');
  vi.stubEnv(
    'WORKSPACE_POD_SPEC',
    JSON.stringify({
      ...task.podSpec,
      provider: 'pi',
      pi: { api: 'openai-completions', models: [{ id: 'raon-1-mini' }] },
    }),
  );
  vi.stubEnv('WORKSPACE_PI_MODELS', 'raon-1-mini,' + MUSINSA_CODEX);
  vi.stubEnv('AI_GATEWAY_URL', 'https://gateway.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', 'test');
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const a = {
    problemId: 'musinsa',
    problemVersionId: 'v1',
    state: 'PREPARING',
  } as Attempt;
  const settings = config.settings(
    undefined,
    undefined,
    undefined,
    codexModels('musinsa'),
  );
  if (!('podSpec' in settings)) throw Error('missing spec');
  return { config, a, spec: settings.podSpec };
}
test('무신사 전용 시작은 일반 모델 설정과 버전 제한을 바꾸지 않는다', () => {
  const { config, spec } = setup();
  expect(
    workspaceCreate.parse({ problemId: 'musinsa', musinsaCodex: true })
      .musinsaCodex,
  ).toBe(true);
  expect(spec.pi?.models.map((m) => m.id)).toEqual([MUSINSA_CODEX]);
  expect(config.settings()).toMatchObject({
    podSpec: { pi: { models: [{ id: 'raon-1-mini' }, { id: MUSINSA_CODEX }] } },
  });
  expect(() => codexModels('other')).toThrow();
  expect(() => codexModels('musinsa', ['raon-1-mini'])).toThrow();
});
test('준비 중인 회원 전용 세션에만 허용한다', () => {
  const { a, spec } = setup();
  expect(() => checkPlanning(a, spec)).not.toThrow();
  for (const overrides of [
    { state: 'RUNNING' },
    { guestId: 'guest' },
    { startedAt: new Date() },
    { problemId: 'other' },
    { prepareUntil: new Date(0) },
  ])
    expect(() =>
      checkPlanning({ ...a, ...overrides } as Attempt, spec),
    ).toThrow();
  expect(() => checkPlanning(a, { ...spec, provider: 'choice' })).toThrow();
  expect(
    planningInput.safeParse({ prompt: 'hello', history: [], model: 'other' })
      .success,
  ).toBe(false);
});
test('서버가 지정한 LiteLLM 엔드포인트만 사용하며 준비 중 도구 호출은 전달하지 않는다', async () => {
  const { a, spec } = setup();
  const db = {
    select: () => ({
      from: () => ({ where: () => [{ title: '과제', request: '수강신청' }] }),
    }),
  };
  const store = {
    db,
    owned: vi.fn(async () => a),
    task: async () => ({ podSpec: spec }),
  };
  const send = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: '응답' } }] }),
  );
  vi.stubGlobal('fetch', send);
  expect(
    await planWithCodex(store as unknown as WorkspaceStore, 'user', 'attempt', {
      prompt: '요구사항',
      history: [],
    }),
  ).toEqual({ reply: '응답' });
  expect(store.owned).toHaveBeenCalledWith('user', 'attempt');
  const [url, init] = send.mock.calls[0];
  expect(url).toBe('https://gateway.test/v1/chat/completions');
  expect(JSON.parse(String(init.body))).toMatchObject({
    model: MUSINSA_CODEX,
    store: false,
  });
  expect(JSON.parse(String(init.body))).not.toHaveProperty('tools');
});
