import { expect, it, vi } from 'vitest';
import { hiringMcp } from './hiring-mcp';
import type { HiringBoard } from './hiring-board';
import { runBoardAgent } from '../../app/(company)/company/hiring/agent-server';

function fixture() {
  const org = crypto.randomUUID(),
    jobId = crypto.randomUUID();
  const job = {
    id: jobId,
    title: '테스트',
    description: '',
    idealCandidate: '',
    ownerId: null,
    reviewerId: null,
    createdAt: '',
    planId: null,
    revision: 1,
    examId: null,
    closed: false,
    stages: ['서류', 'AI 평가', '면접', '합격', '불합격'],
  };
  const people = Array.from({ length: 1280 }, (_, i) => ({
    id: crypto.randomUUID(),
    name: i === 0 ? '가상후보' : '테스트' + i,
    jobId,
    email: '',
    stage: '서류',
    screeningScore: i < 100 ? 95 : i < 500 ? 80 : 65,
    inviteId: null,
    revision: 1,
    position: '프로덕트 디자인',
  }));
  const board: HiringBoard = {
    job,
    manage: true,
    ctx: { people, selected: new Set(), entries: new Map(), state: () => '' },
    read: vi.fn(),
  };
  const input = {
    org,
    jobId,
    question: '가상후보의 접수 자료를 펼쳐줄래',
    history: [] as string[],
    previous: [] as string[],
    selected: [] as string[],
    excluded: [] as string[],
    anonymous: false,
  };
  const signal = new AbortController().signal;
  return { board, input, people, signal };
}

it('MCP 목록에서 모델이 고른 도구를 실제 호출하고 가명만 전달한다', async () => {
  const { board, input, signal, people } = fixture();
  const result = await hiringMcp(
    input,
    board,
    'test',
    signal,
    async (_key, _signal, tools, context) => {
      expect(tools.length).toBeGreaterThanOrEqual(15);
      expect(JSON.stringify(context)).not.toContain('가상후보');
      expect(JSON.stringify(context)).not.toContain(people[0].id);
      expect(JSON.stringify(context)).toContain('[후보1]');
      return { name: 'open_application', arguments: { source: 'named' } };
    },
  );
  expect(result).toMatchObject({
    result: { openApplication: true, ids: [people[0].id] },
  });
});

it('MCP 호출에서 서류 순위, 메모 범위와 남은 지원자 근거를 서버가 결정한다', async () => {
  const { board, input, signal, people } = fixture();
  input.question = '처음 500명은 AI 평가로 넘기고 선두 100명에 우수자라고 기록';
  const output = await hiringMcp(input, board, 'test', signal, async () => ({
    name: 'preview_move',
    arguments: { source: 'all', top: 500, memoTop: 100, memo: '우수자' },
  }));
  if (!('result' in output)) throw Error();
  const r = output.result;
  expect(r.ids).toEqual(people.slice(0, 500).map((p) => p.id));
  expect(r.batchMemo?.personIds).toEqual(r.ids.slice(0, 100));
  expect(r.previewAction).toBe(true);
  expect(people.every((p) => p.stage === '서류')).toBe(true);
  input.excluded = r.ids;
  input.previous = r.ids;
  input.question = '보류된 분들 중 놓치면 아까울 세 분만';
  const read = vi.fn(async (path: RequestInfo | URL) => {
    if (String(path).endsWith('/search'))
      return Response.json({
        matches: people.slice(499, 504).map((p) => p.id),
        missing: [],
        next: null,
      });
    const i = people.findIndex((p) => String(path).endsWith(p.id));
    expect(i).toBeGreaterThanOrEqual(500);
    return Response.json({
      applicationText: '신청 시간이 ' + i + '초에서 42초로 줄었습니다.',
    });
  });
  const response = await hiringMcp(
    input,
    { ...board, read },
    'test',
    signal,
    async () => ({
      name: 'review_applications',
      arguments: { source: 'remaining', count: 3 },
    }),
  );
  expect(response).toMatchObject({
    result: {
      ids: people.slice(500, 503).map((p) => p.id),
      summary: expect.stringContaining('780명'),
    },
  });
});

it('모델이 허용되지 않은 도구나 ID를 직접 지정할 수 없다', async () => {
  const { board, input, signal, people } = fixture();
  for (const call of [
    { name: 'send_mail', arguments: {} },
    { name: 'preview_move', arguments: { source: 'all', ids: [people[0].id] } },
  ]) {
    await expect(
      hiringMcp(input, board, 'test', signal, async () => call),
    ).rejects.toThrow();
  }
  input.previous = [crypto.randomUUID()];
  const choose = vi.fn();
  expect(await hiringMcp(input, board, 'test', signal, choose)).toMatchObject({
    result: { ids: [] },
  });
  expect(choose).not.toHaveBeenCalled();
});

it('읽기 전용, 익명 조회에서는 전형 변경과 메일 작업을 열지 않는다', async () => {
  const { board, input, signal } = fixture();
  for (const name of ['preview_move', 'draft_mail', 'select_applicants']) {
    const choose = async () => ({ name, arguments: { source: 'named' } });
    expect(
      await hiringMcp(
        input,
        { ...board, manage: false },
        'test',
        signal,
        choose,
      ),
    ).toMatchObject({ result: { ids: [] } });
    expect(
      await hiringMcp(
        { ...input, anonymous: true },
        board,
        'test',
        signal,
        choose,
      ),
    ).toMatchObject({ result: { ids: [] } });
  }
});

it('화면에서 원래 문장 그대로 서버에 보내며 오류 시 기존 정규식으로 재실행하지 않는다', async () => {
  const { board, input, signal } = fixture();
  const mock = vi.fn(async () => new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', mock);
  try {
    await expect(
      runBoardAgent(
        board.ctx,
        board.job,
        input.org,
        '서류 500등까지 선택해',
        [],
        signal,
        () => {},
      ),
    ).rejects.toThrow();
    expect(mock).toHaveBeenCalledOnce();
    expect(mock).toHaveBeenCalledWith(
      '/api/company/hiring-agent',
      expect.objectContaining({
        body: expect.stringContaining('서류 500등까지 선택해'),
      }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  [
    '서류전형 500등까지 AI 평가로 옮기고 상위 100등은 메모에 서류전형 우수자임을 명시해. 남은 사람들에게는 탈락 메일 보내.',
    true,
  ],
  [
    '서류전형 500등까지 AI 평가로 옮기고 상위 100등은 메모에 서류전형 우수자임을 명시해. 남은 사람들에게는 메모로 탈락 후보임을 적어둬.',
    false,
  ],
] as const)(
  '복합 요청의 두 집단과 잔류자 명단을 검증한다 %s',
  async (question, mail) => {
    const { input, board, signal, people } = fixture();
    const r = await hiringMcp(
      { ...input, question, selected: [people[0].id] },
      board,
      'test',
      signal,
      async () => ({
        name: 'preview_move',
        arguments: {
          source: 'selected',
          stage: '서류전형',
          top: 500,
          memoTop: 100,
          rejectionDraft: mail,
        },
      }),
    );
    if (!('result' in r)) throw Error();
    expect(r.result.ids).toEqual(people.slice(0, 500).map((p) => p.id));
    expect(r.result.batchMemo).toEqual({
      personIds: people.slice(0, 100).map((p) => p.id),
      text: '서류전형 우수자',
    });
    expect(
      mail ? r.result.rejectionIds : r.result.remainingMemo?.personIds,
    ).toEqual(people.slice(500).map((p) => p.id));
    expect(r.remainingRevisions).toHaveLength(780);
  },
);
it.each([
  ['서류 101위부터 150위까지만 선택해', 50, 100],
  ['서류 50등 한 명만 체크해', 1, 49],
  ['서류 상위 10% 체크해', 128, 0],
  ['서류 직무별로 상위 3명씩 선택해', 3, 0],
  ['서류 상위 쉰 명을 선택해', 50, 0],
  ['서류 80점만 선택해', 400, 100],
] as const)(
  '순위와 점수 단위를 대조한다 %s',
  async (question, count, start) => {
    const { input, board, signal, people } = fixture();
    const r = await hiringMcp(
      { ...input, question },
      board,
      'test',
      signal,
      async () => ({
        name: 'select_applicants',
        arguments: { source: 'all', top: 50 },
      }),
    );
    expect(r).toMatchObject({
      result: {
        ids: people.slice(start, start + count).map((p) => p.id),
        boardSelection: true,
      },
    });
  },
);
it('선택 명단과 직전 결과가 다를 때 다른 지원자에게 메모를 남기지 않는다', async () => {
  const { input, board, signal, people } = fixture();
  const r = await hiringMcp(
    {
      ...input,
      question: '선택된 사람들한테 메모로 ‘논의 필요’ 남겨 줘',
      selected: [people[2].id],
      previous: [people[8].id],
    },
    board,
    'test',
    signal,
    async () => ({
      name: 'preview_note',
      arguments: { source: 'previous', memo: '논의 필요' },
    }),
  );
  expect(r).toMatchObject({
    result: { ids: [people[2].id], previewAction: true, text: '논의 필요' },
  });
});

import commands from './hiring-commands.fixture.json';

// Replay tool choices on a fresh synthetic board. No gateway credentials, e-mail, or DB writes.
it.each(commands)('$id · $question', async ({ id, question, tool, args }) => {
  const { board, people, input, signal } = fixture();
  people[0].name = '강건혁';
  people[1].name = '김수현';
  if (id === 'review9') for (const p of people) p.position = '백엔드';
  const selected = people.slice(0, 3),
    previous = people.slice(5, 12);
  const ids = (rows: typeof people) => rows.map((p) => p.id);
  if (id.startsWith('rank')) {
    people.forEach((p, i) => {
      p.position = ['백엔드', '프론트엔드', '프로덕트 디자인'][i % 3];
      p.screeningScore = i % 101;
    });
    for (const p of people.slice(1200)) {
      p.stage = 'AI 평가';
      board.ctx.entries.set(p.id, {
        state: '채점 완료',
        report: {
          total: 100 - p.screeningScore,
          scores: [],
          skills: [],
          evidence: { proof: '합성' },
        },
      } as unknown as NonNullable<ReturnType<typeof board.ctx.entries.get>>);
    }
  }
  if (['action22', 'action23', 'action28', 'action29'].includes(id))
    for (const p of selected) p.stage = 'AI 평가';
  const read: typeof fetch = async (path) =>
    String(path).endsWith('/search')
      ? Response.json({
          matches: ids(people.slice(0, 600)),
          missing: [],
          next: null,
        })
      : Response.json({
          applicationText:
            '배치 처리 시간을 ' +
            String(path).slice(-3) +
            '분에서 2분으로 줄였습니다.',
        });
  const output = await hiringMcp(
    {
      ...input,
      question,
      selected: ids(selected),
      previous: ids(previous),
      excluded: ids(people.slice(0, 500)),
    },
    { ...board, read },
    'test',
    signal,
    async () => ({ name: tool, arguments: args }),
  );
  if (tool === 'other_request') {
    expect(output).toEqual({ delegate: true });
    return;
  }
  if (!('result' in output)) throw Error('unexpected delegation');
  const r = output.result;
  if (
    [
      'action15',
      'action16',
      'action17',
      'action18',
      'action19',
      'action20',
      'action26',
      'action27',
      'review24',
      'review25',
    ].includes(id)
  ) {
    expect(r.ids).toHaveLength(0);
    expect(r.previewAction).toBeFalsy();
    expect(r.boardSelection).toBeFalsy();
    expect(r.mailDraft).toBeUndefined();
    return;
  }
  if (tool === 'clear_selection') {
    expect(r.boardSelection).toBe(true);
    expect(r.ids).toHaveLength(0);
    return;
  }
  if (id !== 'review26') expect(r.ids.length, r.summary).toBeGreaterThan(0);
  if (tool === 'select_applicants') expect(r.boardSelection).toBe(true);
  if (tool === 'draft_mail') expect(r.mailDraft?.body).toBeTruthy();
  if (tool.startsWith('preview_')) expect(r.previewAction).toBe(true);
  if (tool === 'open_application') expect(r.openApplication).toBe(true);
  if (id.startsWith('review2') && Number(id.slice(6)) >= 26)
    expect(r.anonymous).toBe(true);
  if ('source' in args && args.source === 'selected')
    expect(r.ids.every((pid) => ids(selected).includes(pid))).toBe(true);
  if ('source' in args && args.source === 'previous')
    expect(r.ids.every((pid) => ids(previous).includes(pid))).toBe(true);
  if ('top' in args && args.top) expect(r.ids.length).toBe(args.top);
  if ('bottom' in args && args.bottom) expect(r.ids.length).toBe(args.bottom);
  if (id === 'action5')
    expect(r.batchMemo?.personIds).toEqual(r.ids.slice(0, 100));
  if (id === 'action6') expect(r.remainingMemo?.personIds).toHaveLength(780);
  if (id === 'action7') expect(r.rejectionIds).toHaveLength(780);
});

const interviewQuestion =
  '서류 지원자 상위 30명은 바로 면접 진행하고, 메일도 보내자.';
const splitQuestion =
  interviewQuestion +
  '\n그리고 100등까지는 AI 평가 전형 진행하고.\n남은 사람들 중에 눈에 띄는 사람 두 명 정도만 이야기하고 나머지에겐 탈락메일 보내자.';
function splitFixture() {
  const { board, input, people, signal } = fixture();
  input.question = splitQuestion;
  const read = vi.fn(async (path: RequestInfo | URL) => {
    if (String(path).endsWith('/search'))
      return Response.json({
        matches: people.slice(99, 104).map((p) => p.id),
        missing: [],
        next: null,
      });
    const i = people.findIndex((p) => String(path).endsWith(p.id));
    expect(i).toBeGreaterThanOrEqual(100);
    return Response.json({
      applicationText: '신청 시간이 ' + i + '초에서 42초로 줄었습니다.',
    });
  });

  return { board: { ...board, read }, input, people, signal };
}

const chooseSplit = async () => ({
  name: 'preview_screening_split',
  arguments: {
    interviewThrough: 30,
    assessmentThrough: 100,
    reviewCount: 2,
    interviewMail: true,
    rejectionMail: true,
  },
});

it('서류 순위를 한 번만 계산하고 검토 대상은 탈락 메일에서 제외한다', async () => {
  const { board, input, signal } = splitFixture();
  const response = await hiringMcp(input, board, 'test', signal, chooseSplit);
  if (!('result' in response) || !response.result.split)
    throw Error('missing split');
  const { interviewIds, assessmentIds, reviewIds, rejectionIds } =
    response.result.split;
  expect(
    [interviewIds, assessmentIds, reviewIds, rejectionIds].map(
      (ids) => ids.length,
    ),
  ).toEqual([30, 70, 2, 1178]);
  expect(
    new Set([...interviewIds, ...assessmentIds, ...reviewIds, ...rejectionIds])
      .size,
  ).toBe(1280);
  expect(response.result.details.map((row) => row.id)).toEqual(reviewIds);
  expect(response.revisions).toHaveLength(100);
  expect(response.remainingRevisions).toHaveLength(1180);
});
it('근거 누락, 권한 부족, 취소 또는 단일 도구 오선택 시 일부만 진행하지 않는다', async () => {
  const { board, input, signal } = splitFixture();
  for (const response of [
    await hiringMcp(
      input,
      { ...board, read: vi.fn().mockRejectedValue(Error()) },
      'test',
      signal,
      chooseSplit,
    ),
    await hiringMcp(
      input,
      { ...board, manage: false },
      'test',
      signal,
      chooseSplit,
    ),
    await hiringMcp(
      { ...input, question: input.question + ' 취소' },
      board,
      'test',
      signal,
      chooseSplit,
    ),
    await hiringMcp(input, board, 'test', signal, async () => ({
      name: 'preview_interview',
      arguments: { source: 'all', top: 30 },
    })),
  ])
    expect(response).toMatchObject({
      result: { ids: [], step: { action: 'none' } },
    });
});
it('서류에서 면접으로 직행할 상위 30명과 이동 후 안내 메일을 함께 준비한다', async () => {
  const { board, input, signal } = fixture();
  const response = await hiringMcp(
    { ...input, question: interviewQuestion },
    board,
    'test',
    signal,
    async () => ({
      name: 'preview_interview',
      arguments: { source: 'all', top: 30, thenMail: true },
    }),
  );
  expect(response).toMatchObject({
    result: {
      step: { action: 'interview' },
      destination: '면접',
      ids: expect.arrayContaining([board.ctx.people[0].id]),
      afterMoveMail: { subject: expect.stringContaining('면접') },
    },
  });
  if ('result' in response) expect(response.result.ids).toHaveLength(30);
});
it('AI평가 상위 쉰 명에게 메일 보내자는 채점 완료한 AI 총점 상위 50명의 초안만 연다', async () => {
  const { board, input, people, signal } = fixture();
  input.question = 'AI평가 상위 쉰 명에게 메일 보내자.';
  input.selected = [people[100].id];
  const { developerResult, task, weights, skills, caseGroups } =
    await import('../../../scripts/hiring/developer-results');
  for (const [i, p] of people.slice(0, 82).entries()) {
    p.stage = i === 81 ? '면접' : 'AI 평가';
    p.screeningScore = 100 - i;
    p.email = 'candidate' + i + '@example.com';
    board.ctx.entries.set(p.id, {
      personId: p.id,
      roundId: 'round',
      state: i === 80 ? '미응시' : '채점 완료',
      start: '',
      end: '',
      reminded: false,
      report: {
        ...developerResult(0),
        task,
        weights,
        skills: [...skills],
        question: '',
        idealCandidate: '',
        caseGroups: caseGroups.map((g) => ({ ...g, cases: [...g.cases] })),
        total: i,
      },
    });
  }
  const choose = async () => ({
    name: 'draft_mail',
    arguments: { source: 'all', top: 50 },
  });
  const response = await hiringMcp(input, board, 'test', signal, choose);
  if (!('result' in response)) throw Error('unexpected delegation');
  const r = response.result;
  expect(r.ids).toEqual(
    people
      .slice(30, 80)
      .reverse()
      .map((p) => p.id),
  );
  expect(r.summary).toBe('AI 평가 상위 50명 · 수신 주소 50개');
  expect(r.mailDraft).toBeDefined();
  expect(r.step).toMatchObject({
    action: 'none',
    metric: 'AI',
    stage: 'AI 평가',
  });
  expect(r.previewAction).toBeFalsy();
  expect(board.read).not.toHaveBeenCalled();
});
