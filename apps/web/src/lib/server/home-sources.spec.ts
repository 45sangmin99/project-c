import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { expect, it } from 'vitest';
import { homeRowSchema } from '../../app/(site)/home/home-schema';
import { registerSources, type Context } from './home-sources';

const toss = {
  id: 'toss-scheduling',
  client: '토스',
  title: '6명의 일정 조율',
  job: '프로덕트 디자이너',
  request: '회의 일정을 설계하세요.',
  audience: '디자이너용' as const,
  timeLimitMinutes: null,
  hasFollowUp: true,
  privateAnswer: '개인 답안',
  owner: '개인 식별자',
};
const context: Context = {
  today: '2027-01-12',
  problems: [
    toss,
    {
      ...toss,
      id: 'musinsa',
      client: '무신사',
      title: '수강신청',
      job: '백엔드',
      audience: '개발자용',
      timeLimitMinutes: 180,
    },
    { ...toss, id: 'done', hasFollowUp: false },
    { ...toss, id: 'sent', hasFollowUp: false },
    { ...toss, id: 'started' },
    { ...toss, id: 'fresh', client: '스러운스튜디오' },
  ],
  states: {
    'toss-scheduling': 'submitted',
    musinsa: 'paused',
    done: 'completed',
    sent: 'submitted',
    started: 'in-progress',
    unknown: 'completed',
  },
  submissionTimes: {
    'toss-scheduling': Date.parse('2027-01-11T15:00:00Z'),
    done: Date.parse('2027-01-11T14:59:59Z'),
  },
};

async function connect(data: Context = context) {
  const client = new Client({ name: 'home-test', version: '1.0' });
  const server = new McpServer({ name: 'home-records', version: '1.0' });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  registerSources(server, data);
  await server.connect(remote);
  await client.connect(local);
  function call(args: Record<string, unknown>) {
    return client.callTool({ name: 'read_records', arguments: args });
  }
  async function read(args: Record<string, unknown>) {
    const result = await call(args);
    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result)).not.toContain(toss.privateAnswer);
    expect(JSON.stringify(result)).not.toContain(toss.owner);
    return z
      .object({ rows: homeRowSchema.array() })
      .parse(result.structuredContent).rows;
  }
  return {
    client,
    read,
    call,
    close: () => Promise.all([client.close(), server.close()]),
  };
}

it('읽기 전용 도구만 제공하며 다른 계정과 임의 소스를 거부한다', async ({
  onTestFinished,
}) => {
  const api = await connect();
  onTestFinished(async () => {
    await api.close();
  });
  expect((await api.client.listTools()).tools).toMatchObject([
    {
      name: 'read_records',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
  ]);
  for (const args of [
    { source: 'attempts', userId: 'other' },
    { source: 'selection' },
    { source: 'jobs', companies: ['  '] },
  ]) {
    expect((await api.call(args)).isError).toBe(true);
  }
});

it('채용 기업과 연습 과제 출제사를 구분하고 검색은 원본에만 적용한다', async ({
  onTestFinished,
}) => {
  const api = await connect();
  onTestFinished(async () => {
    await api.close();
  });
  const linked = {
    id: toss.id,
    problemId: toss.id,
    client: '토스',
    company: '스러운스튜디오',
    position: '웹 퍼블리싱 콘텐츠 디자이너',
    title: toss.title,
    state: 'submitted',
  };
  expect(
    await api.read({
      source: 'jobs',
      companies: ['스러운스튜디오'],
      query: '웹  디자인',
    }),
  ).toMatchObject([{ ...linked, role: '디자인' }]);
  expect(
    await api.read({
      source: 'problems',
      problemId: toss.id,
      companies: ['토스'],
    }),
  ).toMatchObject([{ ...linked, role: toss.job }]);
  expect(await api.read({ source: 'jobs', query: '토스' })).toEqual([]);
  expect(await api.read({ source: 'jobs', companies: ['토스'] })).toEqual([]);
  expect(
    await api.read({ source: 'attempts', query: '스러운스튜디오' }),
  ).toEqual([]);
  expect(
    await api.read({
      source: 'problems',
      problemId: toss.id,
      companies: ['스러운스튜디오'],
    }),
  ).toEqual([]);
});

it('진행 중·일시 정지·후속 질문 대기를 이어풀기에 포함하고 제출일은 서울 기준으로 표시한다', async ({
  onTestFinished,
}) => {
  const api = await connect();
  onTestFinished(async () => {
    await api.close();
  });
  expect(await api.read({ source: 'pending' })).toMatchObject([
    { id: toss.id, submitted: '2027-01-12', hasFollowUp: true },
    { id: 'musinsa', duration: 180, state: 'paused' },
    { id: 'started', state: 'in-progress' },
  ]);
  const attempts = await api.read({ source: 'attempts' });
  expect(attempts).toHaveLength(5);
  expect(attempts.find((row) => row.id === 'done')?.submitted).toBe(
    '2027-01-11',
  );
  const fresh = await api.read({ source: 'problems', problemId: 'fresh' });
  expect(fresh).toMatchObject([{ id: 'fresh', state: 'new' }]);
  expect(fresh[0].company).toBeUndefined();
  expect(fresh[0].duration).toBeUndefined();
});

it('이번 주 마감은 오늘부터 일요일까지이며 지난 공고는 과제에도 연결하지 않는다', async ({
  onTestFinished,
}) => {
  const friday = await connect({ ...context, today: '2027-01-15' });
  const saturday = await connect({ ...context, today: '2027-01-16' });
  const sunday = await connect({ ...context, today: '2027-01-10' });
  onTestFinished(async () => {
    await Promise.all([friday.close(), saturday.close(), sunday.close()]);
  });
  const args = { source: 'jobs', thisWeek: true };
  expect(await friday.read(args)).toMatchObject([
    { id: 'musinsa', company: '무신사', deadline: '2027-01-15' },
  ]);
  expect(await saturday.read(args)).toEqual([]);
  expect(await sunday.read(args)).toEqual([]);
  expect(await saturday.read({ source: 'jobs', problemId: 'musinsa' })).toEqual(
    [],
  );
  expect(
    (await saturday.read({ source: 'problems', problemId: 'musinsa' }))[0]
      .jobUrl,
  ).toBeUndefined();
});

it('연결할 과제가 없는 공고의 번호는 필터와 정렬에 따라 바뀌지 않는다', async ({
  onTestFinished,
}) => {
  const api = await connect({ ...context, problems: [] });
  onTestFinished(async () => {
    await api.close();
  });
  const all = await api.read({ source: 'jobs' });
  expect(new Set(all.map((row) => row.id)).size).toBe(all.length);
  const jobs = await api.read({ source: 'jobs', query: 'ｍｕｓｉｎｓａ' });
  expect(jobs).toEqual([all.find((row) => row.company === '무신사')]);
  expect(jobs[0].id).toMatch(/^job-\d+$/);
  expect(jobs[0].problemId).toBeUndefined();
});
