import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import type { Response as HttpResponse } from 'express';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { relayModel } from './model-relay.js';
import { fixture } from './pod.fixture.js';
import { createJob } from './pod-spec.js';
import { trialSettings } from './trial-budget.js';

const verified = {
  isolated: true,
  runner: 'example.test/pi-runner@sha256:' + '1'.repeat(64),
  sidecar: 'example.test/sidecar@sha256:' + '2'.repeat(64),
  gateway: 'example.test/gateway@sha256:' + '3'.repeat(64),
};

beforeEach(() => {
  vi.stubEnv('RAON_API_KEY', 'test-only');
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('AI_GATEWAY_URL', undefined);
  vi.stubEnv('GUEST_TRIAL_VERIFIED_RUNTIME', JSON.stringify(verified));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('체험은 검증한 Pi 이미지를 고정하며 신규 발급을 꺼도 같은 설정으로 복원한다', () => {
  const { config, task } = fixture('api');
  const { podSpec } = trialSettings(config);
  expect(podSpec).toMatchObject({
    provider: 'pi',
    runner: { image: verified.runner },
    gateway: { image: verified.gateway },
    sidecar: { image: verified.sidecar },
    pi: {
      api: 'openai-completions',
      approval: 'ask',
      models: [{ id: 'raon-1-mini', input: ['text'] }],
    },
  });
  const job = createJob(
    { ...task, podSpec },
    'public',
    config.internalOrigin,
    config.internalCA,
  );
  expect(job.spec.template.metadata.labels['sphinx.run/trial']).toBe('true');
  expect(
    createJob(task, 'public', config.internalOrigin, config.internalCA).spec
      .template.metadata.labels['sphinx.run/trial'],
  ).toBeUndefined();
  vi.stubEnv('GUEST_TRIAL_VERIFIED_RUNTIME', undefined);
  expect(config.settings({ ...task, podSpec }, 'pi')).toEqual({ podSpec });
  expect(config.settings()).toMatchObject({ podSpec: { provider: 'choice' } });
});

test.each([
  undefined,
  '{',
  JSON.stringify({ ...verified, isolated: false }),
  JSON.stringify({ ...verified, runner: 'example.test/pi-runner:latest' }),
])('검증되지 않은 환경에는 체험을 배정하지 않는다: %s', (runtime) => {
  const { config } = fixture('api');
  vi.stubEnv('GUEST_TRIAL_VERIFIED_RUNTIME', runtime);
  expect(() => trialSettings(config)).toThrow();
});

test('회원용 게이트웨이가 있어도 라온 키와 학습 이용 거부 확인이 필요하다', () => {
  const { config } = fixture('api');
  vi.stubEnv('AI_GATEWAY_URL', 'https://gateway.example.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', 'test-only');
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'false');
  expect(() => trialSettings(config)).toThrow();
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', '');
  expect(() => trialSettings(config)).toThrow();
});

function relay(upstream: ReadableStream<Uint8Array>) {
  vi.stubGlobal('fetch', async () => new Response(upstream));
  const output = Object.assign(new PassThrough(), {
    status: vi.fn(),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
  });
  const done = relayModel(
    {
      attemptId: 'trial',
      api: 'openai-completions',
      model: 'raon-1-mini',
      path: 'chat/completions',
      body: { model: 'raon-1-mini', stream: true },
      budget: {
        maxInputBytes: 1024,
        maxOutputBytes: 5,
      },
    },
    output as unknown as HttpResponse,
  );
  return { output, done };
}

test('보낸 조각의 합이 응답 상한을 넘으면 초과분을 전달하지 않는다', async () => {
  const { output, done } = relay(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(Buffer.from('1234'));
        controller.enqueue(Buffer.from('56'));
        controller.close();
      },
    }),
  );
  const chunks: Buffer[] = [];
  output.on('data', (chunk) => chunks.push(chunk));
  await done;
  expect(Buffer.concat(chunks).toString()).toBe('1234');
  expect(output.writableFinished).toBe(false);
});

test('답변이 계속 들어오더라도 체험 요청은 120초에 끊는다', async () => {
  vi.useFakeTimers();
  const upstream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = upstream.writable.getWriter();
  const { output, done } = relay(upstream.readable);
  await vi.advanceTimersByTimeAsync(90_000);
  const received = once(output, 'data');
  await writer.write(Buffer.from('abc'));
  await received;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(output.destroyed).toBe(true);
  await writer.abort();
  await done;
});

test('등록된 전체 모델은 기본 허용하고 제한은 새 문제 설정에만 적용한다', () => {
  const { config, task } = fixture('api');
  const ids = Array.from({ length: 18 }, (_, i) => 'model-' + i);
  vi.stubEnv('AI_GATEWAY_URL', 'https://gateway.example.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', 'test-only');
  vi.stubEnv('WORKSPACE_PI_MODELS', ids.join(','));
  vi.stubEnv(
    'WORKSPACE_POD_SPEC',
    JSON.stringify({
      ...(task.podSpec as object),
      pi: { api: 'openai-completions', models: [{ id: 'old' }] },
    }),
  );
  const limited = config.settings(undefined, undefined, undefined, [ids[2]]);
  expect(limited).toMatchObject({
    podSpec: { provider: 'pi', pi: { models: [{ id: ids[2] }] } },
  });
  expect(() =>
    config.settings(undefined, undefined, undefined, ['not-registered']),
  ).toThrow();
  expect(trialSettings(config).podSpec.pi?.models.map((m) => m.id)).toEqual(
    ids,
  );
  if ('podSpec' in limited)
    expect(
      config.settings({ ...task, podSpec: limited.podSpec }, 'pi'),
    ).toEqual(limited);
  expect(config.settings()).toMatchObject({
    podSpec: { pi: { models: ids.map((id) => ({ id })) } },
  });
});
