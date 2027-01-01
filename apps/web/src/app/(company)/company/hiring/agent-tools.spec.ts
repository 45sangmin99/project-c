import { expect, test, afterEach, vi } from 'vitest';
import { jobStep } from '../../../../lib/hiring-plan';
import { runQuery, type Context } from './agent-tools';
import { runAgent } from './agent-run';

const ctx: Context = {
  people: [91, 64, 99, null].map((screeningScore, i) => ({
    screeningScore,
    id: String(i),
    jobId: 'job',
    email: '',
    name: '테스터' + i,
    position: i === 0 ? '백엔드' : '모바일',
    stage: i === 2 ? '면접' : '불합격',
    revision: 0,
    inviteId: null,
  })),
  entries: new Map(),
  selected: new Set(['1']),
  state: () => '',
};
const job = {
  id: 'job',
  title: '개발자',
  description: '개발',
  closed: false,
  revision: 0,
  examId: null,
  planId: null,
  createdAt: '',
  stages: ['서류', 'AI 평가', '면접', '합격', '불합격'],
  ownerId: null,
  reviewerId: null,
  idealCandidate: '',
};
const ask = (question: string) =>
  runAgent(
    ctx,
    job,
    'org',
    question,
    [],
    new AbortController().signal,
    () => {},
  );
afterEach(() => vi.unstubAllGlobals());
test('불합격 전형에서 실제 점수가 있는 사람만 재검토', async () => {
  const [r] = await ask('탈락자 중 눈에 띄는 사람');
  expect(r.ids).toEqual(['0', '1']);
  expect(r.details[0].label).toContain('91점');
  expect(ctx.people[0].stage).toBe('불합격');
});
test('직전 결과가 없을 때 전체 명단으로 확대하지 않음', () => {
  expect(
    runQuery(jobStep.parse({ from: 'last' }), ctx, [], undefined, new Map())
      .ids,
  ).toEqual([]);
});
test('선택 대상과 동시 조건', () => {
  expect(
    runQuery(
      jobStep.parse({
        from: 'selected',
        conditions: [{ metric: '서류', max: 70 }],
      }),
      ctx,
      undefined,
      undefined,
      new Map(),
    ).ids,
  ).toEqual(['1']);
});
test('가명으로 조회하고 지원자 원문을 모델에 보내지 않음', async () => {
  const fetch = vi.fn(async () => Response.json({ steps: [{ who: '후보1' }] }));
  vi.stubGlobal('fetch', fetch);
  const [result] = await ask('테스터0 찾아줘');
  expect(result.ids).toEqual(['0']);
  expect(JSON.stringify(fetch.mock.calls)).not.toContain('테스터0');
});
test('대상을 이어받아 서로 다른 두 작업 수행', async () => {
  const fetch = vi.fn(async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    return Response.json(
      body.mode === 'delegate'
        ? {
            steps: [
              { stage: '불합격', take: 1, order: 'high' },
              { from: 'previous', writer: 'interview', show: 'text' },
              { from: 'previous', writer: 'draft', show: 'text' },
            ],
          }
        : { answer: body.writer },
    );
  });
  vi.stubGlobal('fetch', fetch);
  const results = await ask(
    '불합격자 중 한 명 찾아서 질문하고 메일도 작성해줘',
  );
  expect(results.map((r) => r.ids)).toEqual([['0'], ['0'], ['0']]);
  expect(results.map((r) => r.text)).toEqual([undefined, 'interview', 'draft']);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(fetch.mock.calls)).not.toContain('테스터0');
});
test('조은수 판단하기는 전체 집계나 선택 명단으로 확대하지 않는다', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const people = ctx.people.map((p, i) =>
    i === 2 ? { ...p, name: '조은수' } : p,
  );
  const run = (people: Context['people'], question: string) =>
    runAgent(
      { ...ctx, people },
      job,
      'org',
      question,
      [],
      new AbortController().signal,
      () => {},
    );
  const [one] = await run(people, '조은수 판단하기.');
  expect(one.ids).toEqual(['2']);
  expect(one.summary).not.toContain('평균');
  expect((await run(people, '최없는 판단하기'))[0].ids).toEqual([]);
  const [two] = await run(
    [...people, { ...people[2], id: '4' }],
    '조은수 판단하기',
  );
  expect(two.ids).toEqual(['2', '4']);
  expect(two.summary).toContain('동명이인');
  expect(fetch).not.toHaveBeenCalled();
});
test('이름으로 이동을 요청하면 AI 평가를 목적지로만 사용하고 단일 지원자 확인을 요청', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const person = { ...ctx.people[0], name: '강건빈', stage: '서류' };
  const run = (question: string, people = [person]) =>
    runAgent(
      { ...ctx, people: [...people, ctx.people[1]] },
      job,
      'org',
      question,
      [],
      new AbortController().signal,
      () => {},
    );
  for (const q of [
    '강건빈 AI 평가 스테이지로 옮기기',
    '강건빈을 AI 평가로 이동해줘',
    '강건빈님을 서류에서 AI 평가 단계로 옮겨 주세요',
  ]) {
    const [result] = await run(q);
    expect(result.ids).toEqual([person.id]);
    expect(result.step).toMatchObject({
      stage: '서류',
      action: 'move',
      who: '강건빈',
    });
    expect(result.summary).toContain('서류 전형에서 AI 평가로 이동할 1명');
  }
  const q = '강건빈 AI 평가 스테이지로 옮기기';
  for (const people of [
    [],
    [person, { ...person, id: 'other' }],
    [{ ...person, stage: 'AI 평가' }],
    [{ ...person, stage: '면접' }],
  ]) {
    expect((await run(q, people))[0].step.action).toBe('none');
  }
  expect(fetch).not.toHaveBeenCalled();
});
