import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  completeAttempt,
  listPracticeStates,
  loadAttempt,
  saveAttempt,
} from '@project-c/database';
import { currentUser } from '../../../lib/server/identity';
import { createStudio } from '../../../components/solver/solver';
import { createSigningKey } from '../../../lib/server/signing-key.fixture';
import { GET, POST } from './route';

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/server/identity', () => ({
  currentUser: vi.fn(),
  getDatabase: () => ({}),
}));
vi.mock('@project-c/database', () => ({
  completeAttempt: vi.fn(async () => true),
  loadAttempt: vi.fn(async () => null),
  saveAttempt: vi.fn(),
  listPracticeStates: vi.fn(async () => ({ abc: 'paused' })),
}));

const ORIGIN = 'https://example.org';
const owner = randomUUID();
const key = 'project-c:solver:practice:abc';
const value = {
  version: 4,
  studio: createStudio(),
  remaining: 10,
  submitted: false,
  deadline: null,
  remote: { id: randomUUID(), revision: { 'solution.md': 'a'.repeat(64) } },
};

beforeEach(() => {
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('AUTH_JWT_PRIVATE_KEY', createSigningKey());
  vi.stubEnv('AUTH_URL', ORIGIN);
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/test');
  vi.stubEnv('AUTH_GITHUB_ID', 'test');
  vi.stubEnv('AUTH_GITHUB_SECRET', 'test');
  vi.mocked(currentUser).mockResolvedValue({ id: owner, name: '테스터' });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});
function write(body: unknown, origin = ORIGIN) {
  return POST(
    new Request(ORIGIN + '/api/attempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin },
      body: JSON.stringify(body),
    }),
  );
}
function read(query: string) {
  return GET(new Request(ORIGIN + '/api/attempt?' + query));
}

test('로그아웃, 다른 출처, 다른 사용자 요청은 저장소에 접근하지 않는다', async () => {
  expect(
    (await write({ owner, key, value }, 'https://untrusted.example')).status,
  ).toBe(403);
  expect((await read('owner=' + randomUUID())).status).toBe(403);
  expect((await write({ owner: randomUUID(), key, value })).status).toBe(403);
  vi.mocked(currentUser).mockResolvedValue(null);
  expect((await read('owner=' + owner + '&key=' + key)).status).toBe(401);
  expect((await write({ owner, key, value })).status).toBe(401);
  expect(saveAttempt).not.toHaveBeenCalled();
  expect(loadAttempt).not.toHaveBeenCalled();
  expect(listPracticeStates).not.toHaveBeenCalled();
});

test('상태 목록은 본문을 가져오지 않고, 초안은 파일 버전을 보존한다', async () => {
  expect(await (await read('owner=' + owner)).json()).toEqual({
    states: { abc: 'paused' },
  });
  expect(loadAttempt).not.toHaveBeenCalled();
  expect(await (await read('owner=' + owner + '&key=' + key)).json()).toEqual({
    value: null,
  });
  expect((await write({ owner, key, value })).status).toBe(204);
  expect(saveAttempt).toHaveBeenCalledWith(
    {},
    { key, value, userId: owner, state: 'paused' },
  );
  const submission = {
    studio: createStudio(),
    submittedAt: 1,
    usedSeconds: 3,
    answers: null,
  };
  expect(
    (await write({ owner, key: 'project-c:submission:abc', value: submission }))
      .status,
  ).toBe(204);
  expect(saveAttempt).toHaveBeenLastCalledWith(
    {},
    {
      userId: owner,
      key: 'project-c:submission:abc',
      state: 'submitted',
      value: submission,
    },
  );
});

test('제한 시간이나 질문이 없는 문제도 풀이 화면이 보내는 그대로 저장한다', async () => {
  const studio = createStudio();
  const draft = { version: 4, studio, remaining: null, deadline: null };
  expect(
    (await write({ owner, key, value: { ...draft, submitted: false } })).status,
  ).toBe(204);
  const value = {
    studio,
    submittedAt: 1,
    usedSeconds: null,
    implementation: { languages: ['Python'], missing: ['README.md'] },
    answers: [],
  };
  const body = { owner, key: 'project-c:submission:abc', value };
  expect((await write({ ...body, expectedSubmittedAt: 1 })).status).toBe(204);
  expect(saveAttempt).toHaveBeenLastCalledWith(
    {},
    { userId: owner, key: body.key, state: 'completed', value },
  );
  expect(completeAttempt).not.toHaveBeenCalled();
});

test('답변은 같은 제출 시각의 미완료 기록에 한 번만 반영한다', async () => {
  const body = {
    owner,
    key: 'project-c:submission:abc',
    expectedSubmittedAt: 1,
    value: {
      studio: createStudio(),
      submittedAt: 1,
      usedSeconds: 3,
      answers: ['풀이'],
    },
  };
  expect((await write({ ...body, expectedSubmittedAt: 2 })).status).toBe(400);
  expect((await write(body)).status).toBe(204);
  expect(completeAttempt).toHaveBeenCalledWith(
    {},
    { userId: owner, key: body.key, expectedSubmittedAt: 1, answers: ['풀이'] },
  );
  vi.mocked(completeAttempt).mockResolvedValueOnce(false);
  expect((await write(body)).status).toBe(409);
  expect(saveAttempt).not.toHaveBeenCalled();
});

test('계정 정보 파일, 허용되지 않은 키, 초과 본문을 거절한다', async () => {
  const studio = {
    ...createStudio(),
    files: [{ name: '.codex/auth.json', text: 'not a credential' }],
  };
  expect(
    (await write({ owner, key, value: { ...value, studio } })).status,
  ).toBe(400);
  expect(
    (
      await write({
        owner,
        key,
        value: { ...value, accessToken: 'unexpected' },
      })
    ).status,
  ).toBe(400);
  expect(
    (await write({ owner, key: 'project-c:submission:../other', value }))
      .status,
  ).toBe(400);
  expect(
    (await write({ owner, key, value: { text: 'a'.repeat(2 * 1024 * 1024) } }))
      .status,
  ).toBe(413);
  expect(saveAttempt).not.toHaveBeenCalled();
});

test('토스 과제는 세 답변과 허용된 결과물 URL이 있어야 제출된다', async () => {
  const responses: Record<string, string> = {
    '사용자의 어떤 문제를 발견했나요? 그것이 왜 문제라고 생각했나요?':
      '조율 비용',
    '그 문제를 어떻게 해결했나요?': '시간 선택',
    '왜 이 방식으로 설계했나요?': '선호도 반영',
    '결과물 링크': 'https://drive.google.com./a',
  };
  const body = {
    owner,
    key: 'project-c:submission:toss-scheduling',
    expectedSubmittedAt: 42,
    value: {
      studio: { ...createStudio(), files: [], responses },
      submittedAt: 42,
      answers: [],
      usedSeconds: null,
    },
  };
  expect((await write(body)).status).toBe(400);
  responses['결과물 링크'] = 'javascript:alert(1)';
  expect((await write(body)).status).toBe(400);
  responses['결과물 링크'] = 'https://www.figma.com/design/test';
  responses['그 문제를 어떻게 해결했나요?'] = ' ';
  expect((await write(body)).status).toBe(400);
  expect(saveAttempt).not.toHaveBeenCalled();
  responses['그 문제를 어떻게 해결했나요?'] = '시간 선택';
  expect((await write(body)).status).toBe(204);
  expect(saveAttempt).toHaveBeenCalledWith(
    {},
    { userId: owner, key: body.key, value: body.value, state: 'completed' },
  );
});
