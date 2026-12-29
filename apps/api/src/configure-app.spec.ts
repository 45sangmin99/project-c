import { Body, Controller, type INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type Health, healthSchema } from '@project-c/contracts';
import { afterEach, expect, test } from 'vitest';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

@Controller('sample')
class SampleController {
  @Post()
  create(@Body({ schema: healthSchema }) health: Health): string {
    return health.service;
  }
}

let app: INestApplication;

async function start(hasDocs: boolean): Promise<string> {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [SampleController],
  }).compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs });
  await app.listen(0, '127.0.0.1');
  return `${await app.getUrl()}/api`;
}

afterEach(async () => {
  await app.close();
});

test('문서를 켜지 않으면 주소가 없다', async () => {
  const url = await start(false);

  expect((await fetch(`${url}/docs`)).status).toBe(404);
  expect((await fetch(`${url}/health`)).status).toBe(200);
});

test('문서를 켜면 요청과 응답 형식이 Zod 스키마대로 나온다', async () => {
  const url = await start(true);

  const response = await fetch(`${url}/docs`);
  const html = await response.text();

  expect(response.status).toBe(200);
  expect(html).toContain('/api/health');
  expect(html).toContain('/api/sample');
  expect(html).toContain('requestBody');
  expect(html).toContain('/applicants/imports');
  expect(html).toContain('/applicants/removals');
  expect(html).toContain('text/csv');
  expect(html).toContain('X-Sphinx-Request');
});

test('형식에 맞지 않는 요청을 거절한다', async () => {
  const url = await start(false);
  const send = (body: unknown) =>
    fetch(`${url}/sample`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  expect((await send({ service: 'api', status: 'ok' })).status).toBe(201);
  expect((await send({ service: 'api', status: 'x' })).status).toBe(400);
});
