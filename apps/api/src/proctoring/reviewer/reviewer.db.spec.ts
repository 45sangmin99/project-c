import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { proctoringSessionSchema } from '@project-c/contracts';
import type { Database } from '@project-c/database';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../configure-app.js';
import { DATABASE } from '../../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../../identity/access-token.js';
import {
  createMember,
  type Member,
  testKeys,
} from '../../identity/members.fixture.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const PASSWORD = '테스트에서만 쓰는 비밀번호';

let app: INestApplication;
let baseUrl: string;
/** 로그인했지만 담당자가 아닌 회원 */
let member: Member;

beforeAll(async () => {
  vi.stubEnv('REVIEWER_PASSWORD', PASSWORD);
  const module = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  member = await createMember(app.get<Database>(DATABASE));
});

afterAll(async () => {
  await app.close();
  vi.unstubAllEnvs();
});

function send(
  method: string,
  path: string,
  { cookie = '', body }: { cookie?: string; body?: unknown } = {},
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    redirect: 'manual',
    headers: { cookie, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const login = (password: string) =>
  send('POST', '/reviewer/login', { body: { password } });

/** 담당자만 부를 수 있는 주소 */
const reviewerPaths = (sessionId: string): [string, string, unknown?][] => [
  ['GET', '/reviewer'],
  ['GET', '/invites/none/record'],
  ['GET', '/invites/none/photos'],
  ['GET', '/flags/false-positive-rates'],
  ['POST', '/monitor', { inviteTokens: ['none'] }],
  ['PUT', `/sessions/${sessionId}/flags/key/verdict`, { verdict: 'ok' }],
  ['POST', `/sessions/${sessionId}/complete-review`],
];

test('로그인하지 않았거나 응시자의 쿠키만 있으면 담당자용 주소를 모두 401로 거절한다', async () => {
  const created = await send('POST', '/sessions', {
    cookie: member.cookie,
    body: { mode: 'practice', problemId: '1003', inviteToken: null },
  });
  const { id } = proctoringSessionSchema.parse(await created.json());
  const ownCookie = created.headers.get('set-cookie')?.split(';')[0];
  const cookie = `${ownCookie}; ${member.cookie}`;
  expect((await send('GET', `/sessions/${id}`, { cookie })).status).toBe(200);

  for (const [method, path, body] of reviewerPaths(id)) {
    expect((await send(method, path, { body })).status, path).toBe(401);
    // 다른 기기나 다른 사이트에서 온 요청도 쿠키가 없으므로 같다. 이 컴퓨터에서 왔는지는 보지 않는다.
    expect((await send(method, path, { cookie, body })).status, path).toBe(401);
  }
});

test('비밀번호가 맞으면 다른 사이트의 요청에 붙지 않는 쿠키를 준다', async () => {
  const response = await login(PASSWORD);

  expect(response.status).toBe(204);
  const setCookie = response.headers.get('set-cookie') ?? '';
  for (const attribute of [
    'HttpOnly',
    'Secure',
    'SameSite=Strict',
    'Max-Age=43200',
    'Path=/api/proctoring',
  ]) {
    expect(setCookie).toContain(attribute);
  }
  const cookie = setCookie.split(';')[0];
  for (const [method, path, body] of reviewerPaths(randomUUID())) {
    const { status } = await send(method, path, { cookie, body });
    expect(status, path).not.toBe(401);
  }
});

test('틀린 비밀번호는 401로, 여러 번 틀리면 429로 거절하고 쿠키를 주지 않는다', async () => {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await login('틀린 비밀번호');
    expect(response.headers.get('set-cookie')).toBeNull();
    statuses.push(response.status);
  }
  expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  expect((await login('')).status).toBe(400);
});
