import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, assert, expect, test, vi } from 'vitest';
import {
  codingRequest,
  modelBody,
  readGateway,
  relayModel,
} from './model-relay.js';
import { WorkspaceConfig } from './workspace-config.js';

const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  vi.unstubAllEnvs();
});
async function listen(app: Parameters<typeof createServer>[1]) {
  const server = createServer(app ?? (() => undefined));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  closers.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
function signingKey(): string {
  return generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
}
const KEY = 'server-only-key';
async function relay(
  upstream: express.Handler,
  api: 'openai-completions' | 'anthropic-messages' = 'openai-completions',
) {
  const gateway = await listen(
    express().use(express.json()).post('/v1/*path', upstream),
  );
  const app = express().use(express.json());
  app.post('/*path', (req, res, next) => {
    relayModel(
      {
        attemptId: 'a',
        model: 'm',
        api,
        path: req.path.slice(1),
        body: modelBody.parse(req.body),
        callId: 'call',
      },
      res,
      { url: gateway + '/v1', key: KEY },
    ).catch(next);
  });
  app.use(
    (
      error: { getStatus?: () => number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.sendStatus(error.getStatus?.() ?? 500);
    },
  );
  const url = await listen(app);
  return (path: string, body: object, signal?: AbortSignal) =>
    fetch(url + '/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
}

test('키를 붙여 보내고 답을 받는 대로 넘긴다', async () => {
  let release = () => {};
  const waiting = new Promise<void>((resolve) => (release = resolve));
  const send = await relay(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer ' + KEY);
    assert.equal(req.headers['x-sphinx-call'], 'call');
    assert.equal(req.body.extra, 1);
    res.write('data: 1\n\n');
    await waiting;
    res.end('data: 2\n\n');
  });
  const answer = await send('chat/completions', {
    model: 'm',
    stream: true,
    extra: 1,
  });
  const reader = answer.body?.getReader();
  const first = await reader?.read();
  assert.equal(new TextDecoder().decode(first?.value), 'data: 1\n\n');
  release();
  const second = await reader?.read();
  assert.equal(new TextDecoder().decode(second?.value), 'data: 2\n\n');
});

test('다른 모델이나 다른 형식으로 부를 수 없다', async () => {
  const send = await relay((_req, res) => void res.end('no'));
  assert.equal(
    (await send('chat/completions', { model: 'x', stream: true })).status,
    403,
  );
  assert.equal(
    (await send('embeddings', { model: 'm', stream: true })).status,
    403,
  );
  assert.equal(
    (await send('messages', { model: 'm', stream: true })).status,
    403,
  );
});

test('게이트웨이 오류는 상태와 문구를 넘기되 키를 뺀다', async () => {
  const send = await relay((_req, res) => {
    res.status(503).send('overloaded ' + KEY);
  });
  const answer = await send('chat/completions', { model: 'm', stream: true });
  assert.equal(answer.status, 503);
  const text = await answer.text();
  assert.include(text, 'overloaded');
  assert.notInclude(text, KEY);
});

test('응시자가 취소하면 게이트웨이 요청도 끊는다', async () => {
  const closed = vi.fn();
  const send = await relay((_req, res) => {
    res.on('close', closed);
    res.write('data: 1\n\n');
  });
  const stop = new AbortController();
  const answer = await send(
    'chat/completions',
    { model: 'm', stream: true },
    stop.signal,
  );
  await answer.body?.getReader().read();
  stop.abort();
  await vi.waitFor(() => expect(closed).toHaveBeenCalled());
});

test('한 응시가 동시에 보내는 요청을 제한하고 끝나면 다시 받는다', async () => {
  const held: express.Response[] = [];
  const send = await relay((_req, res) => {
    res.write('data: 1\n\n');
    held.push(res);
  });
  const body = { model: 'm', stream: true };
  const answers = await Promise.all(
    Array.from({ length: 5 }, () => send('chat/completions', body)),
  );
  assert.equal((await send('chat/completions', body)).status, 429);
  for (const res of held) res.end();
  await Promise.all(answers.map((answer) => answer.text()));
  await vi.waitFor(async () => {
    const answer = await send('chat/completions', body);
    assert.equal(answer.status, 200);
    held.at(-1)?.end();
    await answer.text();
  });
});

test('게이트웨이가 없으면 이용 거부를 확인한 라온만 쓴다', () => {
  const raon = {
    RAON_API_KEY: 'raon',
    WORKSPACE_RAON_OPT_OUT_CONFIRMED: 'true',
  };
  assert.deepEqual(readGateway(raon), {
    url: 'https://raon-api.krafton.ai/v1',
    key: 'raon',
  });
  assert.isNull(readGateway({ RAON_API_KEY: 'raon' }));
  assert.isNull(readGateway({ ...raon, AI_GATEWAY_URL: 'https://a.test/v1' }));
  assert.deepEqual(
    readGateway({
      ...raon,
      AI_GATEWAY_URL: 'https://a.test/v1/',
      AI_GATEWAY_KEY: KEY,
    }),
    { url: 'https://a.test/v1', key: KEY },
  );
});

test('시범 계정의 새 응시에만 Pi 이미지를 주고 이어 하는 응시는 바꾸지 않는다', () => {
  const image = 'registry.example.test/a@sha256:' + 'a'.repeat(64);
  const size = { cpu: '100m', memory: '128Mi' };
  const container = { image, requests: size, limits: size };
  const pilotImage = image.replace('/a@', '/pi@');
  const user = '11111111-1111-4111-8111-111111111111';
  vi.stubEnv('WORKSPACES_ENABLED', 'true');
  vi.stubEnv('WORKSPACE_RUNTIME', 'kubernetes');
  vi.stubEnv('WORKSPACE_PRIVATE_BUCKET', 'bucket');
  vi.stubEnv('RAON_API_KEY', 'raon');
  vi.stubEnv('AI_GATEWAY_URL', 'https://gateway.example.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', KEY);
  vi.stubEnv('WORKSPACE_SIGNING_KEY', signingKey());
  vi.stubEnv(
    'WORKSPACE_POD_SPEC',
    JSON.stringify({
      namespace: 'sphinx-attempts-dev',
      provider: 'raon',
      gateway: container,
      runner: container,
      sidecar: container,
    }),
  );
  vi.stubEnv(
    'WORKSPACE_PILOT',
    JSON.stringify({
      users: [user],
      provider: 'pi',
      runner: { ...container, image: pilotImage },
      pi: { api: 'openai-completions', models: [{ id: 'm' }] },
    }),
  );
  const config = new WorkspaceConfig();
  const specOf = (userId?: string) => {
    const settings = config.settings(undefined, undefined, userId);
    assert.ok('podSpec' in settings);
    return settings.podSpec;
  };
  assert.equal(specOf(user).provider, 'pi');
  assert.equal(specOf(user).runner.image, pilotImage);
  assert.equal(specOf(user).pi?.approval, 'ask');
  for (const other of [undefined, user.replace('1', '2')]) {
    assert.equal(specOf(other).provider, 'raon');
    assert.equal(specOf(other).runner.image, image);
    assert.isUndefined(specOf(other).pi);
  }
  vi.stubEnv('AI_GATEWAY_KEY', '');
  assert.throws(() => specOf(user));
  assert.equal(specOf().provider, 'raon');
});

test('코딩 요청의 도구는 보존하고 임의의 게이트웨이 설정은 전달하지 않는다', () => {
  const base = {
    model: 'gpt-6.2-sol',
    stream: true as const,
    messages: [{ role: 'user', content: 'test' }],
    tools: [{ type: 'function', function: { name: 'ping' } }],
  };
  expect(
    codingRequest({
      ...base,
      api_base: 'https://example.test',
      api_key: 'override',
      store: true,
      max_tokens: 100,
    }),
  ).toEqual({ ...base, store: false, max_completion_tokens: 100 });
});
