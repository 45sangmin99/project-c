import { randomUUID } from 'node:crypto';
import {
  assessmentGradeRequest,
  assessmentReport,
  type AssessmentType,
} from '@project-c/contracts';
import { workspaceRequests, type Database } from '@project-c/database';
import { afterEach, expect, test, vi } from 'vitest';
import {
  auditLedger,
  checkCsv,
  compareRows,
  explainComparison,
} from './assessment-checks.js';
import { currentReport, gradeSubmission } from './assessment-grade.js';
import { gradeContext, reviewCriteria } from './assessment-grade-mcp.js';
import { examReport, planAssessment, readPaper } from './assessment-plan.js';
import { assertOwner, type Attempt } from './workspace-policy.js';

const question = '물류센터를 고르세요.\n① A\n② B\n③ D\n④ F';
const table = [
  ['A', 175, 194],
  ['B', 100, 115],
  ['C', 99, 300],
  ['D', 115, 109],
  ['F', 240, 249],
];
const facts = { metric: 'growth', threshold: 100, rows: table };
const ledger = {
  ledger: [
    ['A', 'BEFORE', 38],
    ['A', 'AFTER', 4],
    ['A', 'AFTER', 5],
    ['B', 'AFTER', 11],
  ],
  text: 'EVENT_ID,ID,STATUS,DELTA\nE1,A,APPROVED,3\nE1,A,APPROVED,3\nE2,B,PENDING,3\nE2,B,APPROVED,3\nE3,B,APPROVED,-1',
  rows: [
    ['A', 38, 9],
    ['B', 25, 10],
  ],
};
const auditResult = { 정정내역: 'A 9 → 12', 전체건수: '22' };
function fixture(kind: AssessmentType) {
  const knowledge = kind === 'knowledge';
  const professional = kind === 'professional';
  const data = knowledge ? {} : professional ? ledger : facts;
  return {
    kind,
    data,
    candidate: {
      title: '집계',
      background: '센터별 실적',
      questions: knowledge
        ? [question, question, question]
        : [question, '검산', '설명'],
      rules: ['기준을 확인하세요.'],
      materials: '',
      rows: knowledge ? [] : professional ? ledger.rows : table,
      submission: professional ? 'corrected.csv, report.md' : '답안 제출',
    },
    grading: JSON.stringify({
      assessment: kind,
      rubric: knowledge
        ? [
            ['1번', 33, '정답 대조'],
            ['2번', 33, '정답 대조'],
            ['3번', 34, '정답 대조'],
          ]
        : [
            ['기술', 40, '정확히 계산'],
            ['의도', 35, '조건 적용'],
            ['인지', 25, '근거 작성'],
          ],
      explanations: knowledge
        ? ['첫 해설', '두 번째 해설', '세 번째 해설']
        : undefined,
    }),
    correct: JSON.stringify({
      result: professional
        ? auditResult
        : { '1번': '② B', '2번': '① A', '3번': '④ F' },
      explanation: '비공개 해설 예시',
    }),
    wrong: JSON.stringify({ result: { '1번': '③ D' } }),
  };
}
const answer = '100건 이상인 B가 15% 증가했다.';
function application(choice = '2', body = answer) {
  return [
    {
      path: 'report.md',
      text:
        '## 1번\n' +
        choice +
        '\n\n## 2번\n' +
        body +
        '\n\n## 3번\n기존 규모를 고려했다.',
    },
  ];
}
function rating(index: number, quote: string, rate = '100') {
  return {
    id: 'essay-' + index,
    rate,
    quote,
    detail: '원본과 대조한 근거가 있어요.',
  };
}
const app = readPaper(fixture('application'));
const plan = planAssessment(app, application());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('지식형은 배점 없이 정오와 미응답을 나누고 보기 순서와 해설을 보존한다', () => {
  const p = planAssessment(readPaper(fixture('knowledge')), [
    { path: 'answers.txt', text: '2\r\n\r\n1' },
  ]);
  const r = examReport(p, p.rows, 1);
  expect(r.choices.map((x) => x.verdict)).toEqual([
    'correct',
    'blank',
    'incorrect',
  ]);
  expect(r.choices[2]).toMatchObject({
    selected: 1,
    correct: 4,
    explanation: '세 번째 해설',
    choices: ['A', 'B', 'D', 'F'],
  });
  expect(r.choices[2]).not.toHaveProperty('points');
  expect(r).toMatchObject({ rows: [], total: null, state: 'complete' });
  expect(assessmentReport.safeParse({ ...r, total: 33 }).success).toBe(false);
  expect(JSON.stringify(r)).not.toContain('비공개 해설 예시');
});

test('오답노트는 고른 보기의 이유와 정답의 근거만 보여주고 나머지 보기는 섞지 않는다', () => {
  const raw = fixture('knowledge');
  const grading = JSON.stringify({
    ...JSON.parse(raw.grading),
    choiceNotes: [['오답 A', '맞는 이유', '오답 D', '오답 F'], null, null],
  });
  const p = planAssessment(readPaper({ ...raw, grading }), [
    { path: 'answers.txt', text: '3\n1\n1' },
  ]);
  expect(p.choices[0].explanation).toBe('오답 D 맞는 이유');
  expect(p.choices[1].explanation).toBe('두 번째 해설');
});

test('활용형은 객관식 선택을 바꿔도 서술형 점수가 같고 오답 이유는 실제 수치다', async () => {
  const results = [];
  for (const choice of ['4', '2', '']) {
    const p = planAssessment(app, application(choice));
    const rows = await reviewCriteria(p, p.rows, [], async () => ({
      checks: [
        rating(0, answer),
        rating(1, answer),
        rating(2, '기존 규모', '50'),
      ],
    }));
    results.push(examReport(p, rows, 1));
  }
  expect(results.map((r) => r.total)).toEqual([88, 88, 88]);
  expect(results.map((r) => r.choices[0].verdict)).toEqual([
    'incorrect',
    'correct',
    'blank',
  ]);
  expect(results[0].choices[0].explanation).toContain('3.75%');
  expect(results[0].choices[0].explanation).toContain('15%');
});
test.each([
  ['growth', 'B'],
  ['increase', 'A'],
  ['decline', 'D'],
  ['volume', 'F'],
])('원본 재계산 %s', (metric, key) => {
  const r = compareRows({ ...facts, metric }, '① ' + key);
  expect(r.selected).toBe(key);
  expect(r.facts.find((x) => x.id === 'C')?.eligible).toBe(false);
});
test('동률, 포함 경계와 잘못된 정답표를 구분한다', () => {
  const tied = {
    ...facts,
    rows: [
      ['B', 100, 115],
      ['A', 200, 230],
    ],
  };
  expect(explainComparison(compareRows(tied, '① A'), 'B')).toContain('동률');
  expect(() => compareRows(tied, '② B')).toThrow();
});
test('승인 중복·보류를 배제하고 CSV 순서와 인용부호를 허용하며 중복 ID는 제외한다', () => {
  const data = auditLedger(ledger, auditResult);
  expect(data.total).toBe(22);
  expect(checkCsv('\uFEFFCOUNT,ID\r\n10,B\r\n"12","A"', data, 40).score).toBe(
    40,
  );
  expect(checkCsv('A,12\nA,12\nB,10', data, 40).score).toBe(20);
  expect(checkCsv('B,10\nA,12\nC,13', data, 40).score).toBeLessThan(40);
  expect(checkCsv('', data, 40).score).toBe(0);
  expect(() =>
    auditLedger(ledger, { ...auditResult, 전체건수: '25' }),
  ).toThrow();
});
test('전문평가의 CSV 점수는 모델 장애에도 남고 미응답 보고서는 자동 처리한다', async () => {
  const paper = readPaper(fixture('professional'));
  const files = [
    { path: 'report.md', text: answer },
    { path: 'corrected.csv', text: 'A,12\nB,10' },
  ];
  const p = planAssessment(paper, files);
  const ask = vi.fn(async () => {
    throw Error('timeout');
  });
  const rows = await reviewCriteria(p, p.rows, [], ask);
  expect(rows.map((r) => r.score)).toEqual([40, null, null]);
  expect(examReport(p, rows, 1)).toMatchObject({
    state: 'partial',
    total: null,
  });
  const empty = planAssessment(paper, [
    { path: 'report.md', text: '' },
    files[1],
  ]);
  expect(examReport(empty, empty.rows, 1).total).toBe(40);
});
test('답안에 없는 인용, 중복 판정과 범위 밖 등급은 보류하고 검증된 판정만 재사용한다', async () => {
  const first = await reviewCriteria(plan, plan.rows, [], async () => ({
    checks: [
      rating(0, answer),
      rating(1, '거짓'),
      rating(2, '기존 규모', '999'),
    ],
  }));
  expect(first.map((x) => x.score)).toEqual([40, null, null]);
  const ask = vi.fn(async (_raw: string) => ({
    checks: [
      rating(0, answer, '0'),
      rating(1, answer),
      rating(2, '기존 규모'),
      rating(2, '기존 규모'),
    ],
  }));
  const next = await reviewCriteria(
    plan,
    first,
    ['비밀번호 1234', '인증 번호는 456789', '비율을 비교해 줘'],
    ask,
  );
  expect(ask).toHaveBeenCalledTimes(1);
  const input = JSON.parse(ask.mock.calls[0][0]);
  expect(input.get_rubric.map((x: { id: string }) => x.id)).toEqual([
    'essay-1',
    'essay-2',
  ]);
  expect(input.get_prompt_history).toEqual(['비율을 비교해 줘']);
  expect(input.verify_calculation.selected).toBe('B');
  expect(input.get_reference_answers.alternativesAllowed).toBe(true);
  expect(next.map((x) => x.score)).toEqual([40, 35, null]);
});
test('다른 표현의 근거는 해당 문항의 원문을 인용하고 확인한다', async () => {
  const other = 'B는 종전의 1.15배로 증가했다.';
  const p = planAssessment(app, application('2', other));
  const rows = await reviewCriteria(p, p.rows, [], async () => ({
    checks: [rating(0, other), rating(1, '기존 규모'), rating(2, '기존 규모')],
  }));
  expect(rows[0]).toMatchObject({ quote: other, score: 40 });
  expect(rows[1].score).toBeNull();
});
test('채점 재시도에 응시자가 점수나 임의 파일을 지정할 수 없다', () => {
  expect(
    assessmentGradeRequest.safeParse({ retry: 1, total: 100 }).success,
  ).toBe(false);
  expect(assessmentGradeRequest.safeParse({ files: [] }).success).toBe(false);
  const r = examReport(plan, plan.rows, 1, true);
  expect(currentReport({ report: r, at: 0 }, { retry: 1 }, 100)?.state).toBe(
    'processing',
  );
  expect(currentReport({ report: r, at: 0 }, {}, 80000)?.state).toBe('partial');
  expect(
    currentReport({ report: r, at: 0 }, { retry: 1 }, 80000),
  ).toBeUndefined();
});

function scenario(
  kind: AssessmentType,
  changes: Partial<Attempt> = {},
  legacy = false,
) {
  const owner = randomUUID(),
    id = randomUUID();
  const a = {
    id,
    provider: 'assessment',
    problemId: 'rastra-' + randomUUID(),
    taskId: null,
    state: 'SUBMITTED',
    submissionId: randomUUID(),
    submissionRef: 'manifest',
    problemVersionId: randomUUID(),
    ...changes,
  } as Attempt;
  const records = new Map<string, { digest: string; result: unknown }>();
  const db = {
    select: () => ({
      from: (t: unknown) => ({
        where: () =>
          t === workspaceRequests
            ? {
                orderBy: () => ({
                  limit: async () => [
                    records.get([...records.keys()].sort().at(-1) ?? ''),
                  ],
                }),
              }
            : { limit: async () => (legacy ? [{ id }] : []) },
      }),
    }),
    execute: vi.fn(async () => ({ rows: [fixture(kind)] })),
    insert: () => ({
      values: (v: { key: string; digest: string; result: unknown }) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            if (records.has(v.key)) return [];
            records.set(v.key, v);
            return [{ key: v.key }];
          },
        }),
      }),
    }),
  };
  const store = {
    owned: async (u: string, k: string) =>
      assertOwner(u === owner && k === id ? a : null),
    db: db as unknown as Database,
  };
  const storage = {
    open: vi.fn(async (_a: Attempt, path: string) => ({
      path,
      text: kind === 'knowledge' ? '2\n1\n4' : application()[0].text,
    })),
  };
  const events = { history: vi.fn(async () => []) };
  return {
    storage,
    events,
    db,
    records,
    run: (retry?: number, u = owner) =>
      gradeSubmission(store, storage, events, u, id, { retry }),
  };
}
test('정정형은 원본과 마감별 계산을 분리해 서술형 채점에만 인계한다', async () => {
  const changes = [
    ['15:08', 'A', 'AFTER', 100, '승인'],
    ['15:24', 'C', 'AFTER', 140, '승인'],
    ['15:48', 'C', 'BEFORE', 100, '승인'],
    ['15:53', 'C', 'AFTER', 80, '대기'],
    ['15:57', 'C', 'BEFORE', 90, '반려'],
    ['16:00', 'A', 'AFTER', 245, '승인'],
    ['16:07', 'C', 'AFTER', 142, '승인'],
    ['16:13', 'C', 'BEFORE', 90, '승인'],
  ];
  const materials = [
    '정정 이력',
    '처리 시각 | ID | 항목 | 변경 후 건수 | 상태',
    ...changes.map((row) => row.join(' | ')),
  ].join('\n');
  const original = fixture('application');
  const raw = {
    ...original,
    data: { ...facts, extended: true, changes },
    candidate: {
      ...original.candidate,
      answerFormat: 'decision-v1',
      materials,
    },
  };
  const p = planAssessment(readPaper(raw), application());
  expect(p.choices[0].verdict).toBe('correct');
  expect(p.tasks.map((t) => t.id)).toEqual(['essay-0', 'essay-1', 'essay-2']);
  const context = JSON.parse(await gradeContext(p, p.tasks, []));
  const {
    original: rank,
    proposal,
    snapshots,
  } = context.verify_calculation.review;
  expect(rank[0].id).toBe('B');
  expect(proposal).toMatchObject({ id: 'C', eligible: false });
  expect(
    snapshots[0].ranked.slice(0, 2).map((r: { id: string }) => r.id),
  ).toEqual(['A', 'C']);
  expect(snapshots[0].applied).toEqual({
    'A.AFTER': '16:00',
    'C.BEFORE': '15:48',
    'C.AFTER': '15:24',
  });
  expect(snapshots[1].ranked[0]).toMatchObject({
    id: 'C',
    before: 100,
    after: 142,
  });
  expect(snapshots[1].applied['C.AFTER']).toBe('16:07');
  expect(context.check_constraints.materials).toBe(materials);
  const changed = {
    ...raw,
    candidate: {
      ...raw.candidate,
      materials: materials.replace('반려', '승인'),
    },
  };
  expect(() => planAssessment(readPaper(changed), application())).toThrow(
    '정정 이력',
  );
});

function shortFixture(second = 'C', third = 'A,B') {
  const raw = fixture('application');
  return {
    ...raw,
    candidate: { ...raw.candidate, answerFormat: 'id-list-v1' },
    grading: JSON.stringify({
      assessment: 'application',
      idTasks: { analysis: 'overall', decision: 'ten' },
      rubric: [
        ['1번', 0, '정오'],
        ['2번', 50, 'ID 한 개'],
        ['3번', 50, 'ID 목록'],
      ],
    }),
    correct: JSON.stringify({
      result: { '1번': '② B', '2번': second, '3번': third },
      explanation: '비공개 해설 예시',
    }),
  };
}
function shortFile(second: string, third: string) {
  return {
    path: 'report.md',
    text: '## 1번\n4\n\n## 2번\n' + second + '\n\n## 3번\n' + third,
  };
}
test('단답형은 원본에서 재계산하고 객관식 오답이나 풀이 근거 없이도 두 답을 채점한다', async () => {
  const x = scenario('application');
  x.db.execute.mockResolvedValue({ rows: [shortFixture()] });
  x.storage.open.mockResolvedValue(shortFile('C', 'A,B'));
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const r = await x.run();
  expect(r).toMatchObject({
    state: 'complete',
    total: 100,
    choices: [{ verdict: 'incorrect' }],
    rows: [
      { id: 'short-2', score: 50 },
      { id: 'short-3', score: 50 },
    ],
  });
  expect(x.events.history).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
test('단답형은 공란·오답·순서·중복을 구분하고 잘못된 정답표는 거부한다', () => {
  const paper = readPaper(shortFixture());
  for (const [input, issue] of [
    ['B,A', '오름차순'],
    ['A,A,B', '한 번만'],
    ['A, B', '공백 없이'],
  ]) {
    const p = planAssessment(paper, [shortFile('', input)]);
    expect(p.rows.map((r) => r.score)).toEqual([0, 0]);
    expect(p.rows[0].title).toContain('미응답');
    expect(p.rows[1].detail).toContain(issue);
  }
  expect(
    planAssessment(paper, [shortFile('B', 'A,B')]).rows.map((r) => r.score),
  ).toEqual([0, 50]);
  expect(() =>
    planAssessment(readPaper(shortFixture('F')), [shortFile('F', 'A,B')]),
  ).toThrow('정답표');
  expect(() =>
    planAssessment(readPaper(shortFixture('C', 'A,F')), [
      shortFile('C', 'A,F'),
    ]),
  ).toThrow('정답표');
});
test('타인, 미제출, 가상환경, 기업 과제, 이전 평가에 새 채점을 시작하지 않는다', async () => {
  const x = scenario('knowledge');
  await expect(x.run(undefined, randomUUID())).rejects.toThrow();
  expect(x.db.execute).not.toHaveBeenCalled();
  for (const changes of [
    { state: 'RUNNING' },
    { taskId: 'active' },
    { problemId: 'company' },
  ] as const) {
    const other = scenario('knowledge', changes);
    await expect(other.run()).rejects.toThrow();
    expect(other.storage.open).not.toHaveBeenCalled();
  }
  expect(await scenario('knowledge', {}, true).run()).toEqual({
    state: 'legacy',
  });
});
test('객관식만 있으면 모델과 대화 이력을 열지 않고 결과를 재사용한다', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const x = scenario('knowledge');
  const r = await x.run();
  expect(r.state).toBe('complete');
  expect(await x.run(1)).toEqual(r);
  expect(x.storage.open).toHaveBeenCalledTimes(1);
  expect(x.events.history).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
test('두 탭의 요청은 모델 호출 한 번만 허용하고 실패한 항목만 명시적으로 재시도한다', async () => {
  const x = scenario('application');
  vi.stubEnv('RAON_API_KEY', 'local-test-only');
  const fetch = vi.fn(async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    const ids = JSON.parse(body.messages[1].content).get_rubric.map(
      (t: { id: string }) => t.id,
    );
    const result =
      ids.length === 3
        ? [rating(0, answer)]
        : [rating(1, answer), rating(2, '기존 규모')];
    const chunk = {
      choices: [
        {
          delta: { content: JSON.stringify({ checks: result }) },
          finish_reason: 'stop',
        },
      ],
    };
    return new Response(
      'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n',
    );
  });
  vi.stubGlobal('fetch', fetch);
  await Promise.all([x.run(), x.run()]);
  expect((await x.run()).state).toBe('partial');
  expect(fetch).toHaveBeenCalledTimes(1);
  const [r] = await Promise.all([x.run(1), x.run(1)]);
  expect(await x.run()).toMatchObject({
    state: 'complete',
    total: 100,
    round: 2,
  });
  expect(r.state).not.toBe('legacy');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(x.records.size).toBe(4);
});
