import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { workspaceConsentVersion } from '@project-c/contracts';
import { workspaceTasks, workspaces } from '@project-c/database';
import { eq } from 'drizzle-orm';
import type { Response as HttpResponse } from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createSeparateTables } from '../proctoring/separate-tables.fixture.js';
import { CollectorController } from './collector.controller.js';
import { fixture } from './pod.fixture.js';
import { trialSettings } from './trial-budget.js';
import { WorkspaceEvents } from './workspace-events.js';
import { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stream() {
  return Object.assign(new PassThrough(), {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
  }) as unknown as HttpResponse;
}

test('체험 중에는 라온을 계속 사용할 수 있고 마감 후에는 요청을 거절한다', async () => {
  const { config } = fixture('api');
  const image = 'example.test/verified@sha256:' + '1'.repeat(64);
  vi.stubEnv(
    'GUEST_TRIAL_VERIFIED_RUNTIME',
    JSON.stringify({
      isolated: true,
      runner: image,
      gateway: image,
      sidecar: image,
    }),
  );
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', 'trial-only');
  vi.stubEnv('AI_GATEWAY_URL', 'https://member.example.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', 'member-only');
  const fetchModel = vi.fn(async (_url: string, _init: RequestInit) => {
    return new Response('data: [DONE]\n\n');
  });
  vi.stubGlobal('fetch', fetchModel);
  const files = new WorkspaceStorage(config);
  const { db, drop } = await createSeparateTables();
  try {
    const [a] = await db
      .insert(workspaces)
      .values({
        guestId: randomUUID(),
        problemId: 'test-case',
        runtime: 'kubernetes',
        runtimeId: config.runtimeId,
        taskId: randomUUID(),
        state: 'RUNNING',
        consentAt: new Date(),
        consentVersion: workspaceConsentVersion,
        training: false,
        startedAt: new Date(),
        durationSeconds: 3600,
        submissionLimit: 1024,
        materialsKey: 'practice-materials/test-case/v1.json',
        provider: 'pi',
        model: 'raon-1-mini',
        deadlineAt: new Date(Date.now() + 3600000),
      })
      .returning();
    await db.insert(workspaceTasks).values({
      attemptId: a.id,
      generation: a.generation,
      taskId: a.taskId,
      ...trialSettings(config),
    });
    const store = new WorkspaceStore(db, config);
    const controller = new CollectorController(
      store,
      files,
      new WorkspaceEvents(store, files),
    );
    const headers = {
      'x-task-id': a.taskId!,
      authorization: 'Bearer ' + store.collectorToken(a),
    };
    const input = {
      stream: true as const,
      model: 'raon-1-mini',
      messages: [{ role: 'user', content: '코드를 읽어 주세요.' }],
      tools: [{ type: 'function', function: { name: 'read' } }],
      max_tokens: 999999,
      max_completion_tokens: 999999,
      n: 200,
      best_of: 200,
    };
    const ask = (body = input, path = 'chat/completions', call?: string) =>
      controller.model(
        a.id,
        path,
        { ...headers, 'x-sphinx-call': call },
        body,
        stream(),
      );
    await expect(ask({ ...input, model: 'other' })).rejects.toMatchObject({
      status: 403,
    });
    await expect(ask(input, 'responses')).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      ask({
        ...input,
        messages: [{ role: 'user', content: '가'.repeat(90000) }],
      }),
    ).rejects.toMatchObject({ status: 413 });
    await expect(
      controller.model(
        a.id,
        'chat/completions',
        headers,
        {
          ...input,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image_url',
                  image_url: { url: 'https://example.test/image' },
                },
              ],
            },
          ],
        },
        stream(),
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchModel).not.toHaveBeenCalled();
    fetchModel.mockResolvedValueOnce(
      new Response('overloaded', { status: 503 }),
    );
    const failed = stream();
    await controller.model(a.id, 'chat/completions', headers, input, failed);
    expect(failed.status).toHaveBeenCalledWith(503);
    for (let i = 0; i < 21; i++) {
      await ask(input, 'chat/completions', randomUUID());
    }
    expect(fetchModel).toHaveBeenCalledTimes(22);
    const [url, init] = fetchModel.mock.calls[1];
    expect(url).toBe('https://raon-api.krafton.ai/v1/chat/completions');
    expect(init.headers).toMatchObject({ authorization: 'Bearer trial-only' });
    const payload = JSON.parse(String(init.body));
    expect(payload).toMatchObject({
      model: 'raon-1-mini',
      messages: input.messages,
      tools: input.tools,
      max_completion_tokens: 4096,
    });
    expect(payload).not.toHaveProperty('max_tokens');
    expect(payload).not.toHaveProperty('n');
    expect(payload).not.toHaveProperty('best_of');
    await db
      .update(workspaces)
      .set({ deadlineAt: new Date(0) })
      .where(eq(workspaces.id, a.id));
    await expect(ask()).rejects.toMatchObject({ status: 403 });
    await db
      .update(workspaces)
      .set({ provider: 'raon', deadlineAt: new Date(Date.now() + 3600000) })
      .where(eq(workspaces.id, a.id));
    await expect(
      controller.ide(a.id, headers, {
        question: '다른 경로로 질문',
        history: [],
        files: [],
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchModel).toHaveBeenCalledTimes(22);
  } finally {
    files.onApplicationShutdown();
    await db.$client.end();
    await drop();
  }
}, 30000);
