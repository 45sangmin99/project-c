import { afterEach, expect, test, vi } from 'vitest';
import { createToolChooser, readModelConfig } from './model-tools.js';

const custom = {
  ASSISTANT_AI_URL: 'https://ai.example.test/v1/chat/completions',
  ASSISTANT_AI_KEY: 'fake-custom-key',
  ASSISTANT_AI_MODEL: 'other-model',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test('주소를 정하지 않으면 Raon을 쓰고, 키가 없으면 쓰지 않는다', () => {
  expect(readModelConfig({ RAON_API_KEY: ' fake-raon-key ' })).toMatchObject({
    url: 'https://raon-api.krafton.ai/v1/chat/completions',
    key: 'fake-raon-key',
  });
  expect(readModelConfig({})).toBeNull();
});

test('다른 주소에 Raon 키를 보내지 않는다', () => {
  const { ASSISTANT_AI_KEY: _, ...withoutKey } = custom;
  expect(() =>
    readModelConfig({ ...withoutKey, RAON_API_KEY: 'fake-raon-key' }),
  ).toThrow();
});

test('설정만 바꾸면 다른 모델에 그 모델의 옵션으로 요청한다', async () => {
  const fetchModel = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({
      choices: [
        {
          message: {
            tool_calls: [
              {
                id: '1',
                type: 'function',
                function: { name: 'answer', arguments: '{}' },
              },
            ],
          },
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetchModel);
  const config = readModelConfig({
    ...custom,
    RAON_API_KEY: 'fake-raon-key',
    ASSISTANT_AI_OPTIONS: '{"temperature":0.2}',
  });
  if (!config) {
    throw new Error('설정을 읽지 못했습니다.');
  }

  await createToolChooser(config, AbortSignal.timeout(1000))([], []);

  const [url, init] = fetchModel.mock.calls[0];
  const body: unknown = JSON.parse(String(init.body));
  expect(url).toBe(custom.ASSISTANT_AI_URL);
  expect(init.headers).toMatchObject({
    Authorization: 'Bearer fake-custom-key',
  });
  expect(body).toMatchObject({ model: 'other-model', temperature: 0.2 });
  expect(body).not.toHaveProperty('reasoning_effort');
});
