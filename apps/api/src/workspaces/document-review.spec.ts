import { judgeTurns, verifyAdvice } from './conversation-review.js';
import { expect, test, vi, afterEach } from 'vitest';
import { storedGrade, storedReview, replayNotes } from '@project-c/contracts';
import {
  scoreDocuments,
  documentNotes,
  documentPrompts,
  prepareDocuments,
} from './document-review.js';
const code = [
  { text: 'main.py:app = FastAPI()', source: 'main.py:1', turn: 0 },
  {
    text: 'tests/test_main.py:assert body',
    source: 'tests/test_main.py:1',
    turn: 0,
  },
];
const prompts = [
  '수정 전후 같은 질문을 반복해서 이전 답변이 남는지 확인해 줘.',
];
test('OfficeAgent 제출에서 각 지표를 분리하고 저장된 판정을 같은 원문에만 복원한다', async () => {
  const requests: string[] = [];
  const ask = async (prompt: string) => {
    requests.push(prompt);
    if (prompt.includes('\nU')) expect(prompt).not.toContain(prompts[0]);
    if (prompt.includes('\nP')) expect(prompt).not.toContain('main.py');
    if (prompt.includes('\nT7')) expect(prompt).toContain('assert body');
    return { A: 1, B: prompt.includes('\nT5') ? 0 : 1 };
  };
  const plan = await prepareDocuments(prompts, ask);
  const { grade, office } = await scoreDocuments(
    prompts,
    '서술 답안',
    code,
    'submission',
    plan,
    ask,
  );
  expect(new Set(requests).size).toBe(12);
  expect(grade.scores).toEqual({ 기술: 82, 의도: 100, 인지: 100 });
  expect(grade.feedback.기술).toContain('모델 호출 횟수');
  const saved = storedReview.parse({ ...grade, office });
  expect(storedGrade.parse(saved)).toEqual(grade);
  const notes = documentNotes(office, [{ prompt: prompts[0], reply: '확인' }]);
  expect(replayNotes.parse({ notes }).notes).toHaveLength(1);
  expect(documentNotes(office, [{ prompt: '다른 기록', reply: '' }])).toEqual(
    [],
  );
});
test('근거가 범위를 벗어나면 점수를 만들지 않는다', async () => {
  await expect(
    scoreDocuments(
      [],
      '답안',
      code,
      'submission',
      await prepareDocuments([]),
      async () => ({
        A: 2,
        B: 1,
      }),
    ),
  ).rejects.toThrow('invalid reference');
});

test('대화의 빈 근거를 한 번 묻고 서술형으로 보완한 경로를 보존한다', async () => {
  const plan = await prepareDocuments(prompts, async (p) => ({
    A: 1,
    B: p.includes('\nP2') ? 0 : 1,
  }));
  expect(plan.question).toContain('두 요청');
  expect(plan.question).not.toContain('문서가 늘거나');
  const { office } = await scoreDocuments(
    prompts,
    '답변',
    code,
    'submission',
    plan,
    async (p) => ({ A: 1, B: p.includes('\nP2') ? 2 : 1 }),
  );
  expect(office.plan.initial[1].evidence[1].source).toBe('');
  expect(office.checks[1].evidence[1].source).toBe('서술형 1행');
  expect(
    documentNotes(office, [{ prompt: prompts[0], reply: '' }])[0].review,
  ).toContain('보완 후 충족');
});

afterEach(() => {
  vi.unstubAllEnvs();
});
test.each([
  [true, false],
  [false, true],
])(
  '작업 기록 누락 %s, 대화 일부 누락 %s 상태에서도 출제와 보완 채점, 복기를 잇는다',
  async (logsIncomplete, partial) => {
    vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
    const input = documentPrompts(
      {
        lines: [
          { role: 'user', text: prompts[0], requestId: 'a' },
          { role: 'agent', text: '확인', requestId: 'a' },
        ],
        partial,
      },
      logsIncomplete,
    );
    expect(input.partial).toBe(true);
    const plan = await prepareDocuments(
      input.prompts,
      async () => ({ A: 1, B: 0 }),
      input.partial,
    );
    expect(plan.reason).toContain('일부 작업 기록');
    expect(plan.question).toContain('두 요청');
    const { office } = await scoreDocuments(
      input.prompts,
      '보완 답안',
      code,
      'submission',
      plan,
      async (p) => ({ A: 1, B: p.includes('\nP') ? 2 : 1 }),
    );
    expect(office.checks[1].evidence.map((e) => e.source)).toEqual([
      '대화 1',
      '서술형 1행',
    ]);
    expect(
      documentNotes(office, [{ prompt: prompts[0], reply: '확인' }])[0].turn,
    ).toBe(1);
  },
);
test('대화가 없으면 세 항목을 한 번에 묻고 답안을 근거로 채점한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const input = documentPrompts({ lines: [], partial: true }, true);
  const ask = vi.fn(async () => ({ A: 1, B: 1 }));
  const plan = await prepareDocuments(input.prompts, ask, input.partial);
  expect(ask).not.toHaveBeenCalled();
  expect(plan.question).toContain('어떤 상황에서');
  expect(plan.question).toContain('두 요청');
  expect(plan.question).toContain('문서가 늘거나');
  const { office } = await scoreDocuments(
    [],
    '서술 답안',
    code,
    'submission',
    plan,
    ask,
  );
  expect(office.checks.slice(0, 3).every((c) => c.pass && c.turn === 0)).toBe(
    true,
  );
  expect(documentNotes(office, [])).toEqual([]);
});
test('검토 한도를 넘긴 기록도 원래 발화 번호를 유지한다', async () => {
  const plan = await prepareDocuments(
    ['가'.repeat(60001), prompts[0]],
    async (text) => {
      expect(text).not.toContain('가가가');
      return { A: 1, B: 1 };
    },
  );
  expect(plan.initial[0].evidence[0].turn).toBe(2);
  expect(plan.reason).toContain('6만 자');
});

test('전체 세션과 긴 요청·답변을 한 번에 검토하고 순서와 완전성을 검증한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const turns = Array.from({ length: 23 }, (_, i) => ({
    sessionId: i % 2 ? 'A' : 'B',
    prompt: '요청 ' + i,
    reply: '답변 ' + i,
  }));
  turns[1].prompt = '긴 요청 '.repeat(1000) + '마지막 조건';
  turns[2].reply = '긴 답변 '.repeat(1500) + '마지막 결론';
  const notes = turns
    .map((_, i) => ({
      turn: i + 1,
      effect: 'progressed',
      title: '검토',
      review: '다른 파일을 확인했어요.',
      retry: '',
    }))
    .reverse();
  const ask = vi.fn(async (data: string) => {
    expect(data).toContain('마지막 조건');
    expect(data).toContain('마지막 결론');
    expect(data).toContain('답변 22');
    expect(data).not.toContain('sessionId');
    return { summary: '전체 복기', notes };
  });
  const result = await judgeTurns(turns, ask);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(result.notes.map((n) => n.turn)).toEqual(turns.map((_, i) => i + 1));
  expect(result.summary).toBe('전체 복기');
  for (const invalid of [
    notes.slice(1),
    [...notes, notes[0]],
    [...notes, { ...notes[0], turn: 30 }],
    [{ ...notes[0], score: 99 }, ...notes.slice(1)],
  ])
    await expect(
      judgeTurns(turns, async () => ({ summary: '전체', notes: invalid })),
    ).rejects.toThrow();
});
test('복기만 Sol로 전송하며 채점 키와 점수를 사용하지 않는다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('AI_GATEWAY_URL', 'https://gateway.example.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', 'test-key');
  const response = {
    summary: '전체',
    notes: [
      {
        turn: 1,
        effect: 'progressed',
        title: '확인',
        review: '첫 파일을 확인했어요.',
        retry: '',
      },
    ],
  };
  const send = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(response) } }],
    }),
  );
  vi.stubGlobal('fetch', send);
  try {
    const result = await judgeTurns([
      { prompt: '읽어봐', reply: '읽었습니다.' },
    ]);
    expect(result.notes[0].mark).toBe('✓');
    expect(send).toHaveBeenCalledTimes(1);
    const request = JSON.parse(String(send.mock.calls[0][1].body));
    expect(request.messages).toEqual([
      { role: 'system', content: expect.stringContaining('계획의 비중') },
      { role: 'user', content: expect.any(String) },
    ]);
    expect(request.messages[0].content).toContain(
      '이미 나중에 해결한 일을 다시 숙제로 주지 않는다',
    );
    expect(JSON.parse(request.messages[1].content)).toMatchObject({
      targets: [1],
      history: [{ turn: 1, prompt: '읽어봐', reply: '읽었습니다.' }],
    });
    expect(request).toMatchObject({
      model: 'gpt-6.2-sol',
      store: false,
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
test('극단 판정은 사용자 판단과 실제 답변의 인용을 검증한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const input = {
    prompt: '구버전 재사용 위험. 수정 전후 비교해 줘',
    reply: '구버전이 반환됐어요',
    previous: '',
  };
  const note = {
    effect: 'exposed',
    decision: '구버전 재사용 위험',
    check: '수정 전후 비교',
    outcome: input.reply,
    title: '버전 검증',
    review: '결함을 찾았어요',
    retry: '다시 비교해 주세요',
  };
  expect(verifyAdvice(input, note).mark).toBe('!!');
  expect(verifyAdvice(input, { ...note, check: note.decision }).mark).toBe('!');
  const bad = {
    ...note,
    effect: 'broken',
    decision: '버전 조건 삭제',
    check: '',
  };
  expect(verifyAdvice({ ...input, prompt: bad.decision }, bad).mark).toBe('??');
  expect(verifyAdvice(input, bad).mark).toBe('?!');
});

test('짧은 승인도 직전 판단의 구체적인 위험에 따라 달라진다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const input = {
    previous: '다른 문서까지 삭제할까요?',
    prompt: '네',
    reply: '처리했습니다',
  };
  const note = {
    effect: 'risk',
    title: '전체 삭제 허용',
    review: '다른 문서까지 사라질 수 있어요.',
    retry: '변경된 문서만 지워 주세요.',
  };
  expect(verifyAdvice(input, note).mark).toBe('?!');
  expect(() => verifyAdvice(input, { ...note, mark: '✓' })).toThrow();
});

test('같은 승인 문구도 선택의 효과에 따라 구분하고 미확인은 진행에 합산하지 않는다', () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const input = { prompt: 'ㅇㅋ', reply: '진행합니다' };
  const note = {
    title: '선택',
    review: '앞서 제안한 선택을 확인합니다.',
    retry: '',
  };
  for (const [effect, mark] of Object.entries({
    approved: '✓',
    progressed: '✓',
    unclear: '—',
    skipped: '?!',
    repeated: '?!',
    corrected: '!',
    narrowed: '!',
    risk: '?!',
  })) {
    if (mark === '?!')
      expect(() => verifyAdvice(input, { ...note, effect })).toThrow(
        'missing retry',
      );
    expect(
      verifyAdvice(input, {
        ...note,
        effect,
        retry: '실패한 조건만 비교해 줘.',
      }).mark,
    ).toBe(mark);
  }
  expect(() => verifyAdvice(input, { ...note, effect: 'continued' })).toThrow();
});

test('의도에서 빠진 조건만 묻고 구현과 선택, 실험은 각각 한 번 묻는다', async () => {
  const plan = await prepareDocuments(prompts, async (p) => ({
    A: p.includes('\nP2') ? 0 : 1,
    B: 1,
  }));
  const questions = plan.question.split('\n');
  expect(questions).toHaveLength(4);
  expect(questions[0]).toContain('대화 1');
  expect(questions[0]).toContain('재현할 두 요청');
  expect(questions[0]).not.toContain('기대 결과');
  expect(questions[1]).toContain('반환값');
  expect(questions[2]).toContain('다른 방식');
  expect(questions[3]).toContain('불리해지는 상황');
  expect(questions[3]).toContain('어떤 값이 어떻게');
  const full = await prepareDocuments(prompts, async () => ({ A: 1, B: 1 }));
  expect(full.question.split('\n')).toHaveLength(3);
  expect((await prepareDocuments([])).question.split('\n')).toHaveLength(6);
});
test('모든 지표에서 조건 하나씩만 확인되면 두 축 모두 0점인 경우를 재현한다', async () => {
  const ask = async () => ({ A: 1, B: 0 });
  const plan = await prepareDocuments(prompts, ask);
  const { grade, office } = await scoreDocuments(
    prompts,
    '첫 조건만 제시',
    code,
    'submission',
    plan,
    ask,
  );
  expect(grade.scores.의도).toBe(0);
  expect(grade.scores.인지).toBe(0);
  expect(
    office.checks
      .filter((c) => /^[PU]/.test(c.id))
      .every((c) => !!c.evidence[0].source && !c.evidence[1].source),
  ).toBe(true);
});
