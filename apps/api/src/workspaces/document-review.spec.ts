import { expect, test, vi, afterEach } from 'vitest';
import { storedGrade, storedReview, replayNotes } from '@project-c/contracts';
import {
  adviceContext,
  coachTurn,
  judgeTurns,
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

test('채점과 별도로 이전 답변과 현재 대화만 읽고 점수 변경을 허용하지 않는다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const turns = [
    { prompt: '앞선 요청', reply: '버전을 키에 포함할까요?' },
    { prompt: '네', reply: '버전별로 저장합니다.' },
    { prompt: '이후 요청', reply: '' },
  ];
  const input = adviceContext(turns, 2)!;
  expect(input).toEqual({
    previous: turns[0].reply,
    prompt: '네',
    reply: turns[1].reply,
  });
  expect(() => adviceContext(turns, 4)).toThrow();
  const note = {
    effect: 'continued',
    decision: '',
    check: '',
    outcome: '',
    title: '버전별 저장 선택',
    review: '문서 수정 후 같은 질문을 다시 보내 보세요.',
    retry: '',
  };
  expect(await coachTurn(input, async () => note)).toEqual({
    ...note,
    mark: '✓',
  });
  await expect(
    coachTurn(input, async () => ({ ...note, score: 99 })),
  ).rejects.toThrow();
});

test('23개 대화 전부를 독립적으로 판단하고 실패한 장면만 재개한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const turns = Array.from({ length: 23 }, (_, i) => ({
    prompt: '요청 ' + i,
    reply: '답변 ' + i,
  }));
  const notes: Parameters<typeof judgeTurns>[1] = [];
  const note = {
    effect: 'narrowed',
    title: '범위 지정',
    review: '확인할 대상을 좁혔어요.',
    retry: '',
  };
  const ask = vi.fn(async (prompt: string) => {
    if (prompt.includes('"prompt":"요청 2"')) throw Error();
    return note;
  });
  await judgeTurns(turns, notes, async () => {}, ask);
  expect(notes).toHaveLength(22);
  expect(ask).toHaveBeenCalledTimes(24);
  ask.mockClear().mockResolvedValue(note);
  await judgeTurns(turns, notes, async () => {}, ask);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(notes.map((n) => n.turn)).toEqual(turns.map((_, i) => i + 1));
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
  expect((await coachTurn(input, async () => note)).mark).toBe('!!');
  expect(
    (await coachTurn(input, async () => ({ ...note, check: note.decision })))
      .mark,
  ).toBe('!');
  const bad = {
    ...note,
    effect: 'broken',
    decision: '버전 조건 삭제',
    check: '',
  };
  expect(
    (await coachTurn({ ...input, prompt: bad.decision }, async () => bad)).mark,
  ).toBe('??');
  expect((await coachTurn(input, async () => bad)).mark).toBe('?!');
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
  expect((await coachTurn(input, async () => note)).mark).toBe('?!');
  await expect(
    coachTurn(input, async () => ({ ...note, mark: '✓' })),
  ).rejects.toThrow();
});
