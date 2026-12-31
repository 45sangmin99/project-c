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
    'answer_question',
    'open_page',
    'start_practice',
    'show_results',
    'decline',
    'talk',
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
    followUps: [],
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

const matched = [
  'answer',
  {
    jobUrls: [],
    problems: [
      { id: 'course', fit: 'match', reason: '맞아요.' },
      { id: 'meetup', fit: 'match', reason: '맞아요.' },
    ],
    message: '',
  },
] as const;
const graded = {
  problemId: 'course',
  submittedAt: new Date('2026-12-29T00:00:00Z'),
  grade: {
    scores: { 기술: 81, 의도: 72, 인지: 43 },
    feedback: { 기술: '가', 의도: '나', 인지: '실패 상황을 설명해 보세요.' },
    summary: '실패 처리가 빠졌어요.',
    next: '다음',
  },
};

test('공고를 물었는데 모델이 문제 목록을 고르면 회사나 직무를 묻거나 공고를 찾는다', async () => {
  for (const text of ['채용 공고 보여줘', '공고 창 띄워줘', '채용공고 볼래']) {
    const reply = await runAssistant(
      data,
      ask(text),
      openPage('problems', null),
    );
    expect(reply.page).toBeNull();
    expect(reply.text).toContain('회사나 직무를 말해');
  }
  const found = await runAssistant(
    data,
    ask('무신사 공고 보여줘'),
    openPage('problems', null),
  );
  expect(found.page).toBeNull();
  expect(found.problems.map(({ id }) => id)).toEqual(['meetup']);

  const { page } = await runAssistant(
    data,
    ask('공고랑 연결된 문제 목록 열어줘'),
    openPage('problems', null),
  );
  expect(page?.href).toBe('/problems');
});

test('찾아서 시작해 달라고 하면 찾은 문제로 시작 카드까지 이어 간다', async () => {
  const model = script(['find_problems', {}], matched, [
    'start_practice',
    { problemId: 'course' },
  ]);
  const reply = await runAssistant(
    { ...data, practices: ready },
    ask('백엔드 문제 골라서 시작해줘'),
    model.choose,
  );

  expect(reply.start?.problemId).toBe('course');
  expect(reply.problems).toEqual([]);
  expect(model.seen[2]).toEqual(['start_practice', 'finish']);
});

test('시작하자고 하지 않았거나 맞는 문제가 없으면 더 묻지 않는다', async () => {
  const asked = script(['find_problems', {}], matched);
  const reply = await runAssistant(
    data,
    ask('백엔드 문제 추천해줘'),
    asked.choose,
  );
  expect(reply.start).toBeNull();
  expect(reply.problems).toHaveLength(2);
  expect(asked.seen).toHaveLength(2);

  const none = script(
    ['find_problems', {}],
    ['answer', { jobUrls: [], problems: [], message: '없어요.' }],
  );
  expect(
    await runAssistant(data, ask('회계 문제 있으면 시작해줘'), none.choose),
  ).toMatchObject({ text: '없어요.', start: null, problems: [] });
  expect(none.seen).toHaveLength(2);
});

test('문제를 정하지 않고 시작하자고 하면 모델이 고른 문제로 바로 시작하지 않고 먼저 찾는다', async () => {
  const model = script(['start_practice', { problemId: 'course' }], matched, [
    'start_practice',
    { problemId: 'meetup' },
  ]);
  await runAssistant(data, ask('모바일 문제 있으면 시작할래'), model.choose);

  expect(model.seen[1]).toContain('search_problems');
});

test('제출 결과를 보고 부족했던 부분의 문제를 찾는다. 점수는 모델에 보내지 않는다', async () => {
  const sent: unknown[] = [];
  const model = script(
    ['show_results', { problemId: null }],
    ['find_problems', { need: '실패 처리를 연습할 문제' }],
    recommend,
    ['finish', {}],
  );
  const reply = await runAssistant(
    { ...data, submitted: [graded] },
    ask('부족했던 부분 연습할 문제 찾아줘'),
    (messages, tools) => {
      sent.push(messages);
      return model.choose(messages, tools);
    },
  );

  expect(reply.results.map(({ problemId }) => problemId)).toEqual(['course']);
  expect(reply.problems.map(({ id }) => id)).toEqual(['meetup']);
  expect(JSON.stringify(sent[1])).toContain('실패 처리가 빠졌어요.');
  expect(JSON.stringify(sent[2])).toContain('실패 처리를 연습할 문제');
  expect(JSON.stringify(sent)).not.toMatch(/81|72|43/);
});

test('찾은 문제 가운데 바로 시작할 수 있는 것만 고르게 한다', async () => {
  let offered = '';
  const model = script(['find_problems', {}], matched, [
    'start_practice',
    { problemId: 'course' },
  ]);
  await runAssistant(
    { ...data, practices: ready },
    ask('백엔드 문제 골라서 시작해줘'),
    (messages, tools) => {
      offered = JSON.stringify(tools);
      return model.choose(messages, tools);
    },
  );

  // ready에서 작업 공간이 있는 문제는 course뿐이다.
  expect(offered).toContain('course');
  expect(offered).not.toContain('meetup');
});

test('이어 가다 실패하면 그때까지 찾은 것을 보여 준다', async () => {
  const model = script(['find_problems', {}], matched, [
    'start_practice',
    { problemId: 'made-up' },
  ]);
  const reply = await runAssistant(
    { ...data, practices: ready },
    ask('백엔드 문제 골라서 시작해줘'),
    model.choose,
  );

  expect(reply.start).toBeNull();
  expect(reply.problems).toHaveLength(2);
});

test('다른 문제를 푸는 중이면 찾은 문제와 함께 풀던 문제를 알린다', async () => {
  const model = script(['find_problems', {}], matched, [
    'start_practice',
    { problemId: 'course' },
  ]);
  const reply = await runAssistant(
    {
      ...data,
      practices: ready,
      active: { attemptId: 'attempt-1', problemId: 'meetup' },
    },
    ask('백엔드 문제 골라서 시작해줘'),
    model.choose,
  );

  expect(reply.start).toBeNull();
  expect(reply.text).toContain('한 번에 한 문제만');
  expect(reply.problems).toHaveLength(2);
});

const say = (message: string, next: string, need: string | null = null) =>
  ['say', { message, next, need }] as const;

test('부탁이 아닌 말에는 말로 답하고, 필요하면 문제나 평가로 이어 간다', async () => {
  const history = { ...data, practices: ready, submitted: [graded] };
  const talk = (text: string, ...turns: (readonly [string, unknown])[]) =>
    runAssistant(history, ask(text), script(['talk', {}], ...turns).choose);

  expect(await talk('피곤하다', say('쉬어 가요.', 'none'))).toMatchObject({
    text: '쉬어 가요.',
    page: null,
    problems: [],
    followUps: [],
  });
  const found = await talk(
    '실패 처리 연습하고 싶은데',
    say('같이 찾아봐요.', 'find', '실패 처리를 연습할 문제'),
    matched,
  );
  expect(found.problems.map(({ id }) => id)).toEqual(['course', 'meetup']);
  expect(found.text).toMatch(/^같이 찾아봐요\./);

  const shown = await talk('나 잘하고 있어?', say('함께 봐요.', 'results'));
  expect(shown.results.map(({ problemId }) => problemId)).toEqual(['course']);
  expect(shown.followUps).toEqual(['부족했던 점을 연습할 문제 찾아줘']);

  const menu = await talk('뭐 할 수 있어?', say('도와드려요.', 'menu'));
  expect(menu.followUps).toContain('최근 제출 결과 보여줘');
});

test('맞장구와 지쳤다는 말에는 모델이 문제를 붙이려 해도 말로만 답한다', async () => {
  for (const [text, next] of [
    ['오 좋다', 'find'],
    ['오늘 너무 피곤하다', 'recommend'],
  ]) {
    const model = script(['talk', {}], say('그래요.', next, '문제'));
    const reply = await runAssistant(data, ask(text), model.choose);
    expect(reply).toMatchObject({ text: '그래요.', problems: [] });
    expect(model.seen).toHaveLength(2);
  }
});

test('대화할 때 목표와 평가의 요약만 보내고 점수는 보내지 않는다', async () => {
  const sent: unknown[] = [];
  const model = script(['talk', {}], say('좋아요.', 'none'));
  await runAssistant(
    { ...data, submitted: [graded] },
    { ...ask('요즘 어때 보여?'), goal: { role: '백엔드' } },
    (messages, tools) => {
      sent.push(messages);
      return model.choose(messages, tools);
    },
  );
  const text = JSON.stringify(sent[1]);
  expect(text).toContain('백엔드');
  expect(text).toContain('실패 처리가 빠졌어요.');
  expect(text).not.toMatch(/81|72|43/);
});

test('바로 시작할 수 있는 문제를 찾으면 시작할지 묻고, 응이라고 하면 시작 카드를 보여 준다', async () => {
  const history = { ...data, practices: ready };
  const found = await runAssistant(
    history,
    ask('백엔드 문제 추천해줘'),
    script(['find_problems', {}], matched).choose,
  );
  expect(found.text).toContain('‘문제 course’ 문제는 바로 시작할 수 있어요');
  expect(found.followUps).toEqual(['‘문제 course’ 문제 시작할래']);

  const answer = (text: string, offer = found.text) =>
    runAssistant(
      history,
      {
        messages: [
          { role: 'user', text: '백엔드 문제 추천해줘' },
          {
            role: 'assistant',
            text: offer,
            problemIds: ['meetup', 'course'],
          },
          { role: 'user', text },
        ],
      },
      script(['talk', {}], say('네.', 'none')).choose,
    );
  expect((await answer('응 좋아!')).start?.problemId).toBe('course');
  expect((await answer('그래')).start?.problemId).toBe('course');
  // 권하지 않았거나 다른 말이면 시작하지 않는다.
  expect((await answer('그래', '찾았어요.')).start).toBeNull();
  expect((await answer('그래도 어려워 보여')).start).toBeNull();
});

test('풀던 문제가 있으면 다른 문제를 시작하자고 권하지 않는다', async () => {
  const { text, followUps } = await runAssistant(
    {
      ...data,
      practices: ready,
      active: { attemptId: 'attempt-1', problemId: 'meetup' },
    },
    ask('백엔드 문제 추천해줘'),
    script(['find_problems', {}], recommend).choose,
  );
  expect(text).not.toContain('시작');
  expect(followUps).toEqual(['다른 문제 보여줘']);
});

test('무엇을 할지 물으면 먼저 권할 때와 같은 규칙으로 하나를 고른다', async () => {
  const history = { ...data, practices: ready };
  const picked = await runAssistant(
    history,
    { ...ask('다음엔 뭘 하지'), goal: { role: '백엔드' } },
    script(['talk', {}], say('같이 정해요.', 'recommend')).choose,
  );
  expect(picked.text).toMatch(/^‘백엔드’ 준비에/);
  expect(picked.problems.map(({ id }) => id)).toEqual(['course']);
  expect(picked.followUps).toEqual([
    '‘문제 course’ 문제 시작할래',
    '다른 문제 보여줘',
  ]);

  // 버튼으로 물었거나, 문제 없이 권한 말을 받아들이면 모델 없이 고른다.
  const noModel: ChooseTools = () => Promise.reject(new Error('부르면 안 됨'));
  const goal = { role: '백엔드' };
  const asked = await runAssistant(
    history,
    { ...ask('나한테 맞는 문제 골라줘'), goal },
    noModel,
  );
  const accepted = await runAssistant(
    history,
    {
      messages: [
        { role: 'user', text: '안녕' },
        { role: 'assistant', text: '안녕하세요! 같이 연습해 볼까요?' },
        { role: 'user', text: '응' },
      ],
      goal,
    },
    noModel,
  );
  expect(asked.problems[0].id).toBe('course');
  expect(accepted).toEqual(asked);
});

test('먼저 권한 말에 든 점수를 모델에 보내지 않는다', async () => {
  let sent = '';
  const model = script(['talk', {}], say('네.', 'none'));
  await runAssistant(
    data,
    {
      messages: [
        { role: 'assistant', text: '인지가 49점으로 가장 낮았어요.' },
        { role: 'user', text: '그렇구나' },
      ],
    },
    (messages, tools) => {
      sent += JSON.stringify(messages);
      return model.choose(messages, tools);
    },
  );
  expect(sent).toContain('가장 낮았어요');
  expect(sent).not.toContain('49');
});

test('보여 준 문제를 순서로 가리켜 시작하자고 하면 모델 없이 그 문제를 고른다', async () => {
  const practices = ['a', 'b', 'c'].map((id) => ({
    ...practice(id),
    workspace: { versionId: null, minutes: 90 },
  }));
  const pick = async (text: string) =>
    (
      await runAssistant(
        { ...data, practices },
        {
          messages: [
            { role: 'user', text: '추천해줘' },
            {
              role: 'assistant',
              text: '찾았어요.',
              problemIds: ['c', 'a', 'b'],
            },
            { role: 'user', text },
          ],
        },
        script(['talk', {}], say('모델이 답함', 'none')).choose,
      )
    ).start?.problemId;

  expect(await pick('첫 번째 거 풀래')).toBe('c');
  expect(await pick('2번 문제 시작할래')).toBe('a');
  expect(await pick('세 번째로 시작하자')).toBe('b');
  expect(await pick('마지막 문제로 시작할게')).toBe('b');
  // 다른 순서를 말했거나 빼 달라는 말은 모델에 맡긴다.
  expect(await pick('마지막으로 제출한 문제 다시 풀래')).toBeUndefined();
  expect(await pick('첫 번째 거 말고 시작할래')).toBeUndefined();
});

test('풀이 환경이 없는 문제를 고르면 이유를 알리고 바로 풀 수 있는 문제를 권한다', async () => {
  const history = { ...data, practices: ready };
  const reply = await runAssistant(
    history,
    ask('문제 meetup 시작할래'),
    script(['start_practice', { problemId: 'meetup' }]).choose,
  );
  expect(reply).toMatchObject({
    start: null,
    page: { href: '/problems/meetup', shouldOpen: false },
    problems: [{ id: 'course', canStart: true }],
    followUps: ['‘문제 course’ 문제 시작할래'],
  });
  expect(reply.text).toContain('‘문제 meetup’ 문제는 아직 사이트에서');

  const accepted = await runAssistant(
    history,
    {
      messages: [
        { role: 'user', text: '문제 meetup 시작할래' },
        { role: 'assistant', text: reply.text, problemIds: ['course'] },
        { role: 'user', text: '응' },
      ],
    },
    () => Promise.reject(new Error('부르면 안 됨')),
  );
  expect(accepted.start?.problemId).toBe('course');
});

test('아는 회사의 준비를 물으면 화면을 열지 않고 공고의 전형과 연결된 문제로 답한다', async () => {
  const post = {
    company: '가나다',
    brand: 'GANADA',
    title: '신입 개발자',
    role: '개발',
    stage: 'AI 과제',
    detail: '검증 과정도 평가해요.',
    url: 'https://example.test/jobs/1',
    start: '2027-01-04',
    deadline: '2027-01-15',
    logo: '',
    color: '',
    banner: {
      title: '',
      subtitle: '',
      label: '',
      schedule: '',
      poster: '',
      practiceId: 'course',
      theme: 'musinsa',
    },
  } as const;
  const history = { ...data, practices: ready, posts: [post] };
  const reply = await runAssistant(
    history,
    ask('가나다 들어가려면 뭐 해야해?'),
    () => Promise.reject(new Error('부르면 안 됨')),
  );
  expect(reply.page).toBeNull();
  expect(reply.text).toContain('‘AI 과제’ 전형이 있어요');
  expect(reply.text).toContain('1월 4일에 시작해요');
  expect(reply.jobs).toMatchObject([{ company: '가나다', status: 'upcoming' }]);
  expect(reply.problems).toMatchObject([{ id: 'course', canStart: true }]);
  expect(reply.followUps).toContain('‘문제 course’ 문제 시작할래');

  // 모르는 회사면 모델이 화면을 고르더라도 열지 않고 말로 답한다.
  const unknown = await runAssistant(
    history,
    ask('라마바 들어가려면 뭐 해야해?'),
    script(
      ['open_page', { page: 'problems', problemId: null, message: '' }],
      say('직무를 알려 주세요.', 'none'),
    ).choose,
  );
  expect(unknown).toMatchObject({ page: null, text: '직무를 알려 주세요.' });

  // 화면으로 들어가자는 말은 전처럼 바로 연다.
  const opened = await runAssistant(
    history,
    ask('커뮤니티 들어가자'),
    openPage('community', null),
  );
  expect(opened.page).toMatchObject({ href: '/community', shouldOpen: true });
});

test('아는 기술이나 직무로 문제를 찾는 짧은 말은 모델이 대화를 골라도 문제를 찾는다', async () => {
  const history: AssistantData = {
    ...data,
    practices: [
      practice('course'),
      {
        ...practice('meetup'),
        traits: {
          job: '백엔드',
          deliverable: '코드',
          tags: [
            { kind: 'topic', name: 'PostgreSQL', aliases: ['포스트그레'] },
          ],
        },
      },
    ],
  };
  const reply = (text: string, turn: readonly [string, unknown]) =>
    runAssistant(history, ask(text), script(['talk', {}], turn).choose);

  const found = await reply('PostgreSQL 쓰는 거 있어?', recommend);
  expect(found.problems.map(({ id }) => id)).toEqual(['meetup']);
  const asked = await runAssistant(
    history,
    ask('PostgreSQL 쓰는 거 있어?'),
    script(['answer_question', {}], recommend).choose,
  );
  expect(asked.problems.map(({ id }) => id)).toEqual(['meetup']);
  // 직무를 말해도 상담이면 말로 답한다.
  const advice = await reply(
    '백엔드 개발자 되려면 뭐가 중요해?',
    say('기초가 중요해요.', 'none'),
  );
  expect(advice).toMatchObject({ text: '기초가 중요해요.', problems: [] });
});

/** 서비스 질문에 답하는 모델. 어느 근거로 답했는지 함께 돌려준다. */
const answering = (first: string, source: string | null, message: string) =>
  script(
    [
      first,
      first === 'open_page'
        ? { page: 'connections', problemId: null, message: '' }
        : first === 'show_results'
          ? { problemId: null }
          : first === 'decline'
            ? { message: '할 수 없어요.' }
            : {},
    ],
    ['answer', { source, message }],
  );

test('되는지 묻는 말에는 결과 보기를 골라도 질문에 맞춰 답한다', async () => {
  const question = '제출하면 부족한점 알려줄 수 있어?';
  for (const first of ['answer_question', 'show_results', 'decline']) {
    const { choose } = answering(first, '평가 내용', '네, 알려 드려요.');
    expect(await runAssistant(data, ask(question), choose)).toMatchObject({
      text: '네, 알려 드려요.',
      results: [],
      problems: [],
    });
  }
  // 근거가 없으면 원래 답을 쓴다.
  const { choose } = answering('show_results', null, '아마 될 거예요.');
  expect((await runAssistant(data, ask(question), choose)).text).toBe(
    '아직 제출한 문제가 없어요.',
  );
});

test('근거가 없거나 정해지지 않은 주제면 짐작한 답을 내보내지 않는다', async () => {
  for (const source of [null, '요금, 무료인지, 환불']) {
    const { choose } = answering('answer_question', source, '무료예요.');
    const { text } = await runAssistant(data, ask('돈 내야 돼?'), choose);
    expect(text).toContain('모르는 내용');
    expect(text).not.toContain('무료');
  }
});

test('답에 도구 이름이 섞이면 내보내지 않는다', async () => {
  const { choose } = answering(
    'answer_question',
    '평가 내용',
    'show_results로 확인해요.',
  );
  const { text } = await runAssistant(data, ask('점수는 언제 나와?'), choose);
  expect(text).not.toContain('show_results');
});

test('어디서 하는지 물으면 질문에 답하고 화면 버튼도 보여 준다', async () => {
  const { choose } = answering(
    'open_page',
    'AI 도구 연결하기',
    '계정 연결을 눌러 로그인하세요.',
  );
  expect(
    await runAssistant(data, ask('AI 도구는 어떻게 연결해?'), choose),
  ).toMatchObject({
    text: '계정 연결을 눌러 로그인하세요.',
    page: { href: '/connections', shouldOpen: false },
  });
});

test('서비스 질문이라도 근거에 화면이 있으면 버튼을 함께 보여 준다', async () => {
  const { choose } = answering(
    'answer_question',
    '사이트를 쓰는 방법 전체',
    '이용 가이드에 순서가 있어요.',
  );
  const { page } = await runAssistant(
    data,
    ask('이 사이트 어떻게 쓰는 거야?'),
    choose,
  );
  expect(page).toMatchObject({ href: '/guide', shouldOpen: false });
});
