import type { AssistantRequest } from '@project-c/contracts';
import { expect, test } from 'vitest';
import type { AssistantData } from './assistant-tools.js';
import type { ChooseTools } from './model-tools.js';
import type { Practice } from './practice-library.js';
import { runAssistant } from './run-assistant.js';

function practice(id: string): Practice {
  return {
    id,
    title: `문제 ${id}`,
    client: '가 회사',
    job: '백엔드',
    request: '만드세요.',
    audience: '개발자용',
    keywords: [],
    timeLimitMinutes: null,
    text: '',
    workspace: null,
  };
}
const data: AssistantData = {
  today: '2026-12-30',
  progress: {},
  active: null,
  submitted: [],
  graded: [],
  practices: [practice('course'), practice('meetup')],
  posts: [],
};
const ask = (text: string, posting?: string): AssistantRequest => ({
  messages: [{ role: 'user', text }],
  posting,
});

/** 정해 둔 순서대로 도구를 고르는 모델 */
function script(...turns: readonly (readonly [string, unknown])[]) {
  const seen: string[][] = [];
  const choose: ChooseTools = async (_messages, tools) => {
    const [name, input] = turns[Math.min(seen.length, turns.length - 1)];
    seen.push(tools.map((tool) => tool.name));
    return [
      {
        id: 'call-1',
        type: 'function',
        function: { name, arguments: JSON.stringify(input) },
      },
    ];
  };
  return { seen, choose };
}
const recommend = [
  'answer',
  {
    jobUrls: [],
    problems: [{ id: 'meetup', fit: 'match', reason: '맞아요.' }],
    message: '',
  },
] as const;

const openPage = (page: string, problemId: string | null) =>
  script(['open_page', { page, problemId, message: '안내해요.' }], recommend)
    .choose;

test('문제를 찾는 말이면 문제 찾기로 넘기고, 붙여넣은 공고는 바로 넘긴다', async () => {
  const model = script(['find_problems', {}], recommend);
  const found = await runAssistant(data, ask('백엔드 과제'), model.choose);
  expect(found.problems.map(({ id }) => id)).toEqual(['meetup']);
  expect(model.seen[0]).toEqual([
    'find_problems',
    'open_page',
    'start_practice',
    'show_results',
    'decline',
  ]);

  const pasted = script(recommend);
  const sent: unknown[] = [];
  await runAssistant(
    data,
    {
      messages: [
        { role: 'user', text: '동시성 과제' },
        { role: 'assistant', text: '찾았어요.' },
        { role: 'user', text: '맞는 문제' },
      ],
      posting: '채용 공고',
    },
    (messages, tools) => {
      sent.push(messages);
      return pasted.choose(messages, tools);
    },
  );
  expect(pasted.seen).toHaveLength(1);
  expect(pasted.seen[0]).toContain('search_problems');
  // 앞에서 찾던 조건은 보내지 않는다.
  expect(JSON.stringify(sent)).not.toContain('동시성');
});

test('도울 수 없는 부탁은 화면 없이 거절한다', async () => {
  const { choose } = script(['decline', { message: '도울 수 없어요.' }]);
  expect(await runAssistant(data, ask('날씨 어때?'), choose)).toEqual({
    text: '도울 수 없어요.',
    page: null,
    start: null,
    results: [],
    jobs: [],
    problems: [],
  });
});

test('정해 둔 화면만 안내하고, 풀이는 진행 중인 연습만 연다', async () => {
  const started: AssistantData = {
    ...data,
    progress: { course: 'submitted', meetup: 'in-progress' },
    active: { attemptId: 'attempt-1', problemId: 'meetup' },
  };
  const open = async (
    page: string,
    problemId: string | null,
    history = started,
  ) =>
    (await runAssistant(history, ask('열어줘'), openPage(page, problemId)))
      .page;

  expect((await open('connections', null))?.href).toBe('/connections');
  expect(await open('solve', 'meetup')).toMatchObject({
    href: '/problems/meetup/solve?attempt=attempt-1',
    shouldOpen: true,
  });
  expect(await open('result', 'course')).toMatchObject({
    href: '/problems/course/result',
    shouldOpen: true,
  });
  expect((await open('result', 'meetup'))?.href).toBe('/problems/meetup');
  // 없는 문제를 고르면 문제 찾기로 넘긴다.
  expect(await open('problem', 'made-up')).toBeNull();
});

const start = (history: Partial<AssistantData>, text = '이 문제 시작할래') =>
  runAssistant(
    { ...data, ...history },
    ask(text),
    script(['start_practice', { problemId: 'course' }], recommend).choose,
  );
const ready = [
  { ...practice('course'), workspace: { versionId: 'v1', minutes: 90 } },
  practice('meetup'),
];

test('연습은 바로 시작하지 않고 시작할지 묻는다', async () => {
  for (const text of ['이 문제 시작할래', '이 문제 풀이 화면 열어줘']) {
    expect(await start({ practices: ready }, text)).toMatchObject({
      page: null,
      start: {
        problemId: 'course',
        timeLimitMinutes: 90,
        isRetry: false,
        href: '/problems/course/solve?version=v1',
      },
    });
  }
  expect(
    (await start({ practices: ready, progress: { course: 'submitted' } })).start
      ?.isRetry,
  ).toBe(true);
});

test('다른 문제를 푸는 중이거나 작업 공간이 없으면 시작하자고 하지 않는다', async () => {
  const busy = await start({
    practices: ready,
    active: { attemptId: 'attempt-1', problemId: 'meetup' },
  });
  expect(busy.start).toBeNull();
  expect(busy.text).toContain('한 번에 한 문제만');
  expect(busy.page).toMatchObject({
    href: '/problems/meetup/solve?attempt=attempt-1',
    shouldOpen: false,
  });

  const unavailable = await start({});
  expect(unavailable.start).toBeNull();
  expect(unavailable.page?.href).toBe('/problems/course');
});

test('저장된 평가를 그대로 보여 주고, 없으면 이유를 알린다', async () => {
  const show = (problemId: string | null, history: Partial<AssistantData>) =>
    runAssistant(
      { ...data, ...history },
      ask('결과 어땠어?'),
      script(['show_results', { problemId }]).choose,
    );
  const graded = {
    problemId: 'course',
    submittedAt: new Date('2026-12-29T00:00:00Z'),
    grade: {
      scores: { 기술: 80, 의도: 70, 인지: 40 },
      feedback: { 기술: '기술 행동', 의도: '의도 행동', 인지: '인지 행동' },
      summary: '요약',
      next: '다음',
    },
  };
  const waiting = {
    problemId: 'meetup',
    submittedAt: new Date('2026-12-30T00:00:00Z'),
    grade: null,
  };

  const { results, text } = await show(null, { submitted: [waiting, graded] });
  expect(results).toMatchObject([
    { problemId: 'meetup', grade: null, note: expect.stringContaining('평가') },
    {
      problemId: 'course',
      grade: { summary: '요약', focus: { axis: '인지', action: '인지 행동' } },
      note: null,
      href: '/problems/course/result',
    },
  ]);
  // 답변의 글은 다음 질문 때 모델에 보내므로 점수를 넣지 않는다.
  expect(text).not.toMatch(/80|70|40/);
  expect((await show(null, {})).text).toBe('아직 제출한 문제가 없어요.');
  expect(await show('course', { submitted: [waiting] })).toMatchObject({
    results: [],
    page: { href: '/problems/course' },
  });
});

test('열어 달라고 할 때만 바로 열고, 물어보면 버튼만 보여 준다', async () => {
  const guide = (text: string) =>
    runAssistant(data, ask(text), openPage('connections', null));

  expect(await guide('AI 도구 연결 화면 열어줘')).toMatchObject({
    text: 'AI 도구 연결 화면을 열게요.',
    page: { shouldOpen: true },
  });
  for (const text of ['AI 도구는 어떻게 연결해?', '연결 기록 지워줘']) {
    expect(await guide(text)).toMatchObject({
      text: '안내해요.',
      page: { shouldOpen: false },
      problems: [],
    });
  }
});
