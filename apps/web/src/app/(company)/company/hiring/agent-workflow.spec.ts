import { afterEach, expect, it, vi } from 'vitest';
import { type HiringData } from '@project-c/contracts';
import { jobStep } from '../../../../lib/hiring-plan';
import { runAgent, type Turn } from './agent-run';
import { runQuery, type Context } from './agent-tools';
import {
  developerResult,
  task,
  weights,
  skills,
  caseGroups,
} from '../../../../../scripts/hiring/developer-results';

const job: HiringData['jobs'][number] = {
  id: 'job',
  title: '개발자',
  description: '채용',
  idealCandidate: '검증',
  closed: false,
  revision: 0,
  examId: null,
  planId: null,
  createdAt: '',
  stages: ['서류', 'AI 평가', '면접', '처우협의', '합격', '불합격'],
  ownerId: null,
  reviewerId: null,
};

type TestRow = [string, string, number | null, number?, string?];
function context(rows: TestRow[]): Context {
  const ctx: Context = {
    people: [],
    entries: new Map(),
    state: () => '',
    selected: new Set(),
    stages: job.stages,
  };
  for (const [
    name,
    stage,
    screeningScore,
    total,
    position = '백엔드',
  ] of rows) {
    const id = String(ctx.people.length);
    ctx.people.push({
      id,
      name,
      stage,
      screeningScore,
      jobId: job.id,
      email: '',
      position,
      revision: 0,
      inviteId: null,
    });
    if (total == null) continue;
    ctx.entries.set(id, {
      personId: id,
      roundId: 'round',
      state: '채점 완료',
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
        total,
      },
    });
  }
  return ctx;
}
function conversation(ctx: Context) {
  const turns: Turn[] = [];
  return async (question: string) => {
    const results = await runAgent(
      ctx,
      job,
      'org',
      question,
      turns,
      new AbortController().signal,
      () => {},
    );
    turns.push({ question, results });
    return results[0];
  };
}
const rows: TestRow[] = [
  ['임하솔', '서류', 80],
  ['강건빈', '서류', 36, undefined, '프론트엔드'],
  ['임원은', '서류', 74],
  ['조은수', '서류', 76],
  ['손원영', '서류', 74, undefined, '모바일'],
  ['서채우', '면접', 60, 84],
  ['나윤정', '면접', 65, 80],
  ['박수진', '면접', 75, 30],
  ['유진영', '면접', 70, 70],
  ['배현준', '면접', 80, 36],
  ['최현지', '면접', null, 100],
  ['박주빈', '서류', null],
];
afterEach(() => vi.unstubAllGlobals());

it('독립 질문은 이전 탈락 조건을 버리고 두 점수가 모두 기록된 동일 집단으로 계산한다', async () => {
  const ask = conversation(context(rows));
  const rejected = await ask('탈락자 중 눈에 띄는 사람');
  expect(rejected.ids).toEqual(['0', '3', '2', '4', '1']);
  expect(rejected.summary).toContain('6명 중 5명');
  const pair = await ask('서류 점수는 낮은데 AI 평가를 잘 본 사람 찾아줘.');
  expect(pair.ids).toEqual(['5', '6']);
  expect(pair.summary).toContain('비교 대상 5명');
  expect(pair.summary).toContain('서류 70점 미만 · AI 60점 초과');
  expect((await ask('그중에서 AI가 80점 이상인 사람만 남겨줘')).ids).toEqual([
    '5',
    '6',
  ]);
  expect(
    (await ask('반대로 서류는 평균보다 높고 AI는 평균보다 낮은 사람은 누구야?'))
      .ids,
  ).toEqual(['9', '7']);
});

it('현재 공고의 AI 평가가 시작되기 전에는 대기 중인 서류를 탈락자로 간주하지 않는다', async () => {
  const ctx = context([
    ['지원자 가', '서류', 95],
    ['지원자 나', '불합격', 73],
  ]);
  const other = context(rows).entries;
  for (const [id, entry] of other) ctx.entries.set('other-' + id, entry);
  const ask = conversation(ctx);
  expect((await ask('서류 탈락했는데 눈에 띄는 사람 알려줘')).ids).toEqual([
    '1',
  ]);
  ctx.people.push({ ...ctx.people[0], id: 'next', stage: 'AI 평가' });
  expect((await ask('탈락자 중 눈에 띄는 사람')).ids).toEqual(['0', '1']);
  expect(ctx.people[0].stage).toBe('서류');
  ctx.people[0].inviteId = 'assigned';
  expect((await ask('서류 탈락자')).ids).toEqual(['1']);
});
it('이상 이하 및 초과 미만을 유지하며 동일 지표 정렬을 필터로 오인하지 않는다', async () => {
  const ask = conversation(context(rows));
  expect(
    (
      await ask(
        'AI 점수가 70점 이상이고 서류 점수는 65점 미만인 사람을 AI 점수 높은 순으로 보여줘',
      )
    ).ids,
  ).toEqual(['5']);
  expect(
    (await ask('서류가 65점 이하이면서 AI 평가는 70점 초과인 지원자만 보여줘.'))
      .ids,
  ).toEqual(['5', '6']);
  expect(
    (await ask('서류 점수 30점 이하고 AI 평가 점수 70점 넘는 사람 찾아줘')).ids,
  ).toHaveLength(0);
  expect((await ask('그중 백엔드만 보여줘')).ids).toHaveLength(0);
});
it('존재하지 않는 앞선 기준은 전체로 확장되지 않는다', () => {
  for (const from of ['selected', 'last', 'previous']) {
    expect(
      runQuery(
        jobStep.parse({ from }),
        context(rows),
        undefined,
        undefined,
        new Map(),
      ).ids,
    ).toHaveLength(0);
  }
});
it('직무만 교체하면 공통 조건을 보존한다', async () => {
  const ask = conversation(context(rows));
  expect(
    (await ask('서류 탈락자 전체에서 서류 점수 70점 이상인 사람은 몇 명이야?'))
      .ids,
  ).toHaveLength(4);
  expect((await ask('그중 프론트엔드만 보여줘')).ids).toHaveLength(0);
  expect((await ask('이번엔 모바일로 바꿔줘')).ids).toEqual(['4']);
  expect(
    (
      await ask(
        'AI 평가에 못 올라간 백엔드 지원자 중 서류가 74점 넘는 사람 누구야?',
      )
    ).ids,
  ).toEqual(['0', '3']);
});
it('면접 단계와 AI 점수 조건, 동점자, 후속 비교가 함께 적용된다', async () => {
  const ask = conversation(
    context([
      ['가', '면접', 60, 93],
      ['나', '면접', 61, 84],
      ['다', '면접', 65, 81],
      ['라', '면접', 67, 81],
      ['마', '면접', 65, 80],
      ['바', '서류', 90],
    ]),
  );
  const r = await ask(
    '면접 단계 백엔드 지원자 중 AI 평가 점수가 가장 높은 세 명을 보여줘. 3등이 동점이면 동점자도 전부 포함해줘.',
  );
  expect(r.ids).toEqual(['0', '1', '2', '3']);
  expect(
    (
      await ask(
        '방금 명단에서 AI 평가가 동점인 두 사람의 서류 점수만 비교해줘.',
      )
    ).ids,
  ).toEqual(['2', '3']);
});
it('일반 보드 점수는 AI 총점이며 직무별 합계, 평균, 중앙값에 누락이 없다', async () => {
  const ask = conversation(
    context([
      ['가', '면접', 40, 95, '모바일'],
      ['나', '면접', 86, 56, '모바일'],
      ['다', '면접', 51, 55, '모바일'],
      ['라', '면접', 70, 19, '모바일'],
      ['마', '면접', 70, 70],
      ['바', '면접', 70, 81, '프론트엔드'],
    ]),
  );
  const t = await ask(
    '면접 단계에서 보드에 표시된 점수가 70점 이상인 사람을 직무별로 몇 명인지 표로 알려줘. 직무별 명단과 점수, 총원도 같이 보여줘.',
  );
  expect(t.ids).toHaveLength(3);
  expect(t.step.show).toBe('list');
  expect(t.table?.rows.at(-1)).toEqual(['합계', '3명']);
  await ask('면접 단계인 지원자만 직무별 인원');
  const agg = await ask(
    '그중 백엔드와 모바일 각각 AI 평가 점수의 평균과 중앙값을 구해줘.',
  );
  expect(agg.summary).toContain(
    '모바일 4명 · AI 평균 56.3점 · AI 중앙값 55.5점',
  );
  expect(agg.summary).not.toContain('프론트엔드');
  expect((await ask('면접 단계 모바일 지원자 명단 보여줘')).ids).toHaveLength(
    4,
  );
  const r = await ask('그중 AI 평가 50점 이상인 사람은 몇 명이야?');
  expect(r.ids).toHaveLength(3);
  expect(r.summary).toContain('68.7점');
});
it('이름과 목적지, 복수 이름, 대명사를 해결하고 확인창만 요청한다', async () => {
  const ctx = context(rows);
  const before = structuredClone(ctx.people);
  const ask = conversation(ctx);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const [q, id] of [
    ['임원은 AI 평가 단계 진행하자', '2'],
    ['강건빈 AI 평가 스테이지로 옮기기', '1'],
  ]) {
    expect(await ask(q)).toMatchObject({
      ids: [id],
      previewAction: true,
      step: { action: 'move', stage: '서류' },
    });
  }
  await ask('임하솔 어떰?');
  expect((await ask('그럼 이 사람 AI 평가로 옮겨줘')).ids).toEqual(['0']);
  expect(
    (await ask('강건빈이랑 임하솔 둘 다 AI 평가로 옮겨줘')).ids.sort(),
  ).toEqual(['0', '1']);
  expect(await ask('서채우 합격시켜')).toMatchObject({
    ids: ['5'],
    previewAction: true,
    step: { action: 'accept' },
  });
  expect(await ask('조은수 합격시켜.')).toMatchObject({
    ids: ['3'],
    previewAction: true,
    step: { action: 'accept' },
  });
  expect(await ask('임원은 불합격 처리해줘')).toMatchObject({
    ids: ['2'],
    previewAction: true,
    step: { action: 'reject' },
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(ctx.people).toEqual(before);
});
it('이름이 틀리거나 동명이인이면 확인창으로 진행하지 않는다', async () => {
  const ask = conversation(context([...rows, ['임원은', '서류', 69]]));
  for (const q of [
    '임원은 합격시켜',
    '없는이름 합격시켜',
    '임하솔이랑 없는이름 둘 다 AI 평가로 이동해줘',
  ]) {
    const r = await ask(q);
    expect(r.step.action).toBe('none');
    expect(r.previewAction).toBeFalsy();
  }
});
it('지원서 성과에서 더 확인할 점을 요약하며 원문을 모델로 전송하지 않는다', async () => {
  const ctx = context(rows);
  ctx.people[0] = Object.assign(ctx.people[0], {
    hasProfile: true,
    previewRubric: true,
  });
  const fetch = vi.fn(async () =>
    Response.json({
      profile: {
        rows: [
          {
            title: '직무 관련 경험',
            body: '정산 운영',
            points: 18,
            reason: '',
          },
          {
            title: '프로젝트 기여',
            body: '배치 작업으로 소요 시간을 3시간에서 20분으로 단축했습니다.',
            points: 25,
            reason: '',
          },
          {
            title: '직무 기술',
            label: 'SQL',
            body: '팀 프로젝트에 적용',
            points: 18,
            reason: '',
          },
          { title: '지원 동기', body: '데이터 관리', points: 25, reason: '' },
        ],
      },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const r = await conversation(ctx)('임하솔 어떰?');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]).toContain(
    '/api/company/recruiting/org/jobs/job/applicants/0',
  );
  expect(r.details[0].evidence).toContain('3시간에서 20분');
  expect(r.details[0].evidence).toMatch(/검증.*\?/);
  expect(r.details[0].evidence).not.toContain('40/40');
});
it('모델 오류는 데이터 없음으로 오인하지 않는다', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 502 }));
  vi.stubGlobal('fetch', fetch);
  const r = await conversation(context(rows))(
    '업무를 정리해서 중요한 사항을 제안해줘',
  );
  expect(r.text).not.toMatch(/없습니다|0명/);
  expect(r.ids).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('현재 공고의 전형 순서를 따르며 명시한 복귀만 허용한다', async () => {
  const ask = conversation(context(rows));
  expect(await ask('서채우 다음 전형으로 옮겨줘')).toMatchObject({
    ids: ['5'],
    destination: '처우협의',
    previewAction: true,
  });
  expect(await ask('서채우 이전 단계로 돌려줘')).toMatchObject({
    ids: ['5'],
    destination: 'AI 평가',
    previewAction: true,
  });
  expect((await ask('서채우 AI 평가로 옮겨줘')).previewAction).toBeFalsy();
  expect((await ask('임하솔 이전 단계로 돌려줘')).previewAction).toBeFalsy();
});

it('전달한 자료 안에서만 이어지는 대화를 실제 명단 및 처리와 분리한다', async () => {
  const calls: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options: RequestInit) => {
      const data = JSON.parse(String(options.body));
      calls.push(data);
      return Response.json({ answer: '자료만 확인했습니다.' });
    }),
  );
  const ask = conversation(context(rows));
  await ask('임하솔 어떰?');
  const initial = '가상의 지원자 기록만 비교해 줘. 조은수 경력 10개월.';
  expect((await ask(initial)).conversationOnly).toBe(true);
  const r = await ask('조은수 경력을 12개월로 정정해줘.');
  expect(r.conversationOnly).toBe(true);
  expect(r.ids).toEqual([]);
  expect(JSON.stringify(calls)).not.toMatch(
    /임하솔|조은수|screeningScore|직무|이전대화/,
  );
  expect(calls[1]).toMatchObject({
    mode: 'discussion',
    history: [{ answer: '자료만 확인했습니다.' }],
  });
  expect((await ask('현재 공고의 조은수 어떰?')).ids).toEqual(['3']);
});

it('문제를 만들어 검토할 수 있고 수정은 해당 문제를 참조한다', async () => {
  const calls: Record<string, unknown>[] = [];
  const proposal = {
    title: '주문 검토',
    scenario: '상황',
    instructions: '제출',
    estimatedMinutes: 45,
    requirement: '총액',
    deliverables: ['검토인수서'],
    focusSkills: ['검증'],
    hiddenConditions: ['내부기준'],
    resources: [{ name: '원문', content: '입력 자료' }],
    checks: ['총액', '수량', '취소', '변경'].map((label) => ({
      label,
      alternatives: [label],
    })),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      expect(url).toBe('/api/company/model');
      const data = JSON.parse(String(options.body));
      calls.push(data);
      return Response.json({
        proposal: data.revision
          ? { ...proposal, estimatedMinutes: 20 }
          : proposal,
      });
    }),
  );
  const ask = conversation(context(rows));
  const draft = await ask('이 공고 지원자가 풀 문제 만들어 줘');
  expect(draft.draft?.problems[0].source).toBe('model');
  expect(draft.step.action).toBe('none');
  const revision = await ask('20분으로 줄여줘');
  expect(revision.draft?.problems[0]).toMatchObject({
    estimatedMinutes: 20,
    id: draft.draft?.problems[0].id,
  });
  expect(calls[0]).toMatchObject({
    mode: 'proposal',
    jobRole: job.title,
    jobDescription: job.description,
    idealCandidate: job.idealCandidate,
  });
  expect(calls[1]).toMatchObject({
    mode: 'proposal',
    revision: { title: proposal.title },
  });
  expect(JSON.stringify(calls)).not.toMatch(
    /내부기준|강건빈|screeningScore|후보\d|applicants/,
  );
});

it('받는 사람이 없을 때도 복사할 문장에 대상 수, 설명이 섞이지 않는다', async () => {
  const ask = conversation(context(rows));
  await ask('미응시 인원 몇 명이야?');
  const r = await ask(
    '메일 초안을 “기존 초대장을 확인해 주세요”라는 문장을 포함해 한 문장으로 줄여 주세요',
  );
  expect(r.text).toBe('기존 초대장을 확인해 주세요.');
  expect(r.summary).toBe('대상 0명');
  expect(r.step.action).toBe('none');
});

it('일반 지원서 본문은 별도 평가표 없이도 조회하고 관련 업무 근거만 표시한다', async () => {
  const ctx = context(rows);
  ctx.people[0].hasProfile = false;
  const fetch = vi.fn(async () =>
    Response.json({
      applicationText:
        '연락처 test@example.com\n외부 활동 내역입니다.\n데이터 적재 과정을 구현해 집계 시간을 35분 단축했습니다.',
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await conversation(ctx)('임하솔 어떰?');
  expect(result.details[0].evidence).toContain('35분 단축');
  expect(result.details[0].evidence).not.toContain('test@example.com');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]).toContain(
    '/api/company/recruiting/org/jobs/job/applicants/0',
  );
});

it('공고별 집계는 마감 공고와 최종 결과를 구분하고 같은 이름을 합치지 않는다', async () => {
  const ctx = context([
    ['같은이름', '서류', 20],
    ['같은이름', '면접', 50],
    ['확정인', '합격', 70],
  ]);
  const second = { ...job, id: 'other', title: '디자인' };
  const closed = { ...job, id: 'closed', closed: true };
  ctx.organization = {
    jobs: [job, second, closed],
    events: [],
    people: [
      ...ctx.people,
      { ...ctx.people[0], id: 'new', jobId: second.id },
      { ...ctx.people[0], id: 'old', jobId: closed.id },
    ],
  };
  const ask = conversation(ctx);
  const jobs = await ask(
    '열린 공고별로 전형 진행 중인 지원자 수와 중복 뺀 총원',
  );
  expect(jobs.table?.rows).toEqual([
    ['개발자', '2건'],
    ['디자인', '1건'],
    ['합계', '3건'],
  ]);
  expect(jobs.summary).toContain('전체 고유 인원은 미확정');
  expect(jobs.ids).toEqual([]);
  expect(jobs.details).toEqual([]);
  const picked = await ask(
    '그중 지원자가 제일 많은 공고에서 첫 전형을 통과한 건과 아닌 건은?',
  );
  expect(picked.table?.rows).toEqual([
    ['미통과', '1건'],
    ['통과', '1건'],
    ['미확인', '0건'],
    ['합계', '2건'],
  ]);
  expect((await ask('그 공고 합계가 맞는지 검산')).summary).toContain(
    '처음 집계한 2건과 일치',
  );
  expect((await ask('그중 백엔드만 보여줘')).ids).toEqual([]);
});
it('같은 이메일의 대소문자와 공백만 정규화하고 공고별 지원 건수는 유지한다', async () => {
  const ctx = context(rows.slice(0, 2));
  ctx.organization = {
    jobs: [job],
    events: [],
    people: ctx.people.map((p, i) => ({
      ...p,
      email: i ? 'tester@sample.invalid' : ' Tester@Sample.invalid ',
    })),
  };
  const result = await conversation(ctx)('공고별 지원 건수와 중복 제외 인원');
  expect(result.summary).toContain('이메일 중복 제외 1명');
  expect(result.table?.rows.at(-1)).toEqual(['합계', '2건']);
  expect(result.summary).not.toContain('sample.invalid');
});
it('전형 체류일은 한국 날짜로 구간 경계를 나누고 메모, 미래, 다른 단계는 진입 근거에서 제외한다', async () => {
  const ctx = context(
    Array.from({ length: 6 }, (_, i) => ['후보' + i, '면접', 50]),
  );
  ctx.now = Date.parse('2026-11-14T15:01:00Z');
  ctx.organization = {
    jobs: [job],
    people: ctx.people,
    events: [
      ...['01', '02', '08', '09', '16'].map((day, i) => ({
        personId: String(i),
        message: '면접 대상자 선정',
        at: '2026-11-' + day + 'T14:59:00Z',
        author: '담당자',
      })),
      {
        personId: '0',
        message: '평가 메모 추가',
        at: '2026-11-14T15:00:00Z',
        author: '담당자',
      },
      {
        personId: '5',
        message: '서류 → AI 평가',
        at: '2026-10-11T01:00:00Z',
        author: '담당자',
      },
    ],
  };
  const ask = conversation(ctx);
  const first = await ask(
    '현재 단계에 들어온 지 7일 이상 된 지원 건을 전형별로 알려줘',
  );
  expect(first.summary).toContain('2026-11-15');
  expect(first.table?.rows.at(-1)).toEqual(['합계', '3건', '2건']);
  const second = await ask(
    '같은 공고에서 7~13일과 14일 이상 구간으로 대기일 검산',
  );
  expect(second.table?.rows.at(-1)).toEqual(['합계', '2건', '1건', '2건']);
  expect(second.summary).toContain('이전 3건과 일치');
});
it('익명으로 요청한 명단과 이어지는 조회에는 이름, 연락처와 조작 버튼을 표시하지 않는다', async () => {
  const ask = conversation(context(rows));
  const one = await ask('개인정보는 빼고 면접 단계 지원자 명단을 보여줘');
  expect(one.anonymous).toBe(true);
  expect(one.details).toEqual([]);
  expect(one.summary).not.toMatch(/서채우|나윤정/);
  const two = await ask('그중 첫 번째를 합격시켜');
  expect(two.ids).toEqual(['5']);
  expect(two.step.action).toBe('none');
  expect(two.previewAction).toBe(false);
  expect(two.summary).not.toContain('서채우');
  expect(two.details).toEqual([]);
});
it('지원서 검색 결과는 다음 페이지까지 합치고 근거 원문은 일치한 사람만 조회한다', async () => {
  const ctx = context(rows.slice(0, 3));
  const [a, b, c] = [
    crypto.randomUUID(),
    crypto.randomUUID(),
    crypto.randomUUID(),
  ].sort();
  ctx.people.forEach((p, i) => {
    p.id = [a, b, c][i];
    p.hasProfile = true;
  });
  const requests: string[] = [];
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    requests.push(url);
    if (url.endsWith('/search')) {
      const { after, filter } = JSON.parse(String(options.body));
      expect(filter.terms).toEqual([['Kotlin'], ['PostgreSQL']]);
      expect(options.headers).toMatchObject({ 'X-Sphinx-Request': 'hiring' });
      return Response.json(
        after
          ? { matches: [c], missing: [], next: null }
          : { matches: [], missing: [b], next: b },
      );
    }
    return Response.json({
      applicationText:
        'Kotlin과 PostgreSQL을 사용했습니다. test@example.invalid',
    });
  });
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(ctx);
  const r = await ask(
    '지원서에 Kotlin이랑 PostgreSQL을 같이 써본 지원자 찾아줘',
  );
  expect(r.ids).toEqual([c]);
  expect(r.summary).toMatch(/2명 확인 · 자료 없음 1명 · 1명 일치/);
  expect(r.details[0].evidence).toContain('Kotlin과 PostgreSQL');
  expect(r.details[0].evidence).not.toContain('test@example');
  expect(requests).toHaveLength(3);
  expect(requests[2]).toMatch(new RegExp('/' + c + '$'));
  expect(requests).not.toContain('/api/company/model');
  expect((await ask('그중 백엔드만 남겨줘')).ids).toEqual([c]);
});
it('검색 도중 실패하거나 같은 커서가 반복되면 빈 명단이나 부분 결과를 보여주지 않는다', async () => {
  const ctx = context(rows);
  const cursor = crypto.randomUUID();
  const fetch = vi.fn(async () =>
    Response.json({ matches: [cursor], missing: [], next: cursor }),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await conversation(ctx)('Kotlin을 써본 사람 찾아줘');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result.summary).toContain('검색을 완료하지 못했어요');
  expect(result.summary).not.toContain('0명');
  expect(result.ids).toEqual([]);
});
it('검증 근거를 요구하면 제안·누락·미실행 문구와 미채점 기록은 일치로 세지 않는다', async () => {
  const ctx = context(rows.slice(5, 10));
  const proof = [
    '병렬 요청을 실행했다.',
    '순차 요청을 실행했다. 병렬 요청은 실행하지 않았다.',
    '순차 실행만 했다.',
    '병렬 호출을 재현했다.',
    '병렬 요청을 확인했다.',
  ];
  for (const [id, entry] of ctx.entries) {
    if (entry.report)
      entry.report.evidence = {
        ...entry.report.evidence,
        proof: proof[Number(id)],
        prompt: '병렬 요청',
        decision: '병렬 요청',
        limit: '병렬 요청',
      };
    if (id === '4') entry.state = '제출 완료';
  }
  const fetch = vi.fn(async () =>
    Response.json({ terms: [['병렬'], ['요청']] }),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await conversation(ctx)(
    'AI 평가에서 병렬 요청을 검증한 사람 찾아줘',
  );
  expect(result.ids).toEqual(['0', '3']);
  expect(result.details[1].evidence).toEqual('병렬 호출을 재현했다.');
  expect(result.summary).toContain('자료 없음 1명');
  expect(fetch).not.toHaveBeenCalled();
});

it('후속 이동에서 직무를 좁히고 해석되지 않은 조건은 전체 이동으로 확대하지 않는다', async () => {
  const ctx = context(rows);
  const ask = conversation(ctx);
  const first = await ask('현재 서류 단계 지원자 명단 보여줘');
  expect(first.ids).toHaveLength(6);
  const focused = await ask('그중 프론트엔드만 AI 평가로 옮겨줘');
  expect(focused.ids).toEqual(['1']);
  expect(focused.previewAction).toBe(true);
  await ask('현재 서류 단계 지원자 명단 보여줘');
  const complex = await ask(
    '그중 경기권에서 근무했던 사람들 모두 AI 평가로 옮겨줘',
  );
  expect(complex.previewAction).toBeFalsy();
  expect(complex.ids).toEqual([]);
  expect(complex.step.action).toBe('none');
  expect(ctx.people[1].stage).toBe('서류');
});
it('메모는 기존 기록을 표시하고, 인용문 안의 이름과 지시는 대상이나 동작으로 실행하지 않는다', async () => {
  const ctx = context(rows);
  ctx.people[0].memo = '담당 범위 확인';
  const ask = conversation(ctx);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const read = await ask('임하솔 메모 보여줘');
  expect(read.ids).toEqual(['0']);
  expect(read.details[0].evidence).toBe('담당 범위 확인');
  const result = await ask('그 사람한테 “조은수 합격시켜”라고 메모 남겨줘');
  expect(result).toMatchObject({
    ids: ['0'],
    step: { action: 'note' },
    previewAction: true,
    text: '조은수 합격시켜',
  });
  expect(ctx.people[0].memo).toBe('담당 범위 확인');
  expect(fetch).not.toHaveBeenCalled();
});
it('공고 내에서 인용한 메모의 표현만 찾고 활동이 없는 사람을 구분한다', async () => {
  const ctx = context(rows.slice(0, 3));
  ctx.people[0].memo = '화요일 미팅 확정';
  ctx.people[2].memo = '2차 회의 참석';
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const r = await conversation(ctx)('메모에 “미팅”이라고 적힌 사람 찾아줘');
  expect(r.ids).toEqual(['0']);
  expect(r.details[0].evidence).toBe('화요일 미팅 확정');
  expect(r.summary).toContain('자료 없음 1명');
  expect(fetch).not.toHaveBeenCalled();
});

it('개인 질문은 근거 항목에 직접 연결하고 두 명에 대한 후속 면접 준비도 동일한 대상을 사용한다', async () => {
  const ctx = context(rows);
  for (const p of ctx.people) p.hasProfile = true;
  const fetch = vi.fn(async (url: string) => {
    const key = url.split('/').at(-1);
    return Response.json({
      profile: {
        rows: [
          {
            title: '직무 기술',
            label: 'SQL',
            body: '집계 쿼리 작성',
            points: 15,
            reason: '',
          },
          {
            title: '프로젝트 기여',
            label: '운영 ' + key,
            body: '집계 시간을 4시간에서 10분으로 단축했습니다.',
            points: 22,
            reason: '',
          },
        ],
      },
    });
  });
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(ctx);
  const tech = await ask('손원영은 어떤 기술 써봤어?');
  expect(tech.ids).toEqual(['4']);
  expect(tech.details[0].evidence).toBe('SQL · 집계 쿼리 작성');
  expect(tech.summary).not.toContain('평균');
  const interview = await ask(
    '그 사람이 지원서에 쓴 프로젝트에서 딱 하나만 물어볼 거 뽑아줘',
  );
  expect(interview.ids).toEqual(['4']);
  expect(interview.details[0].evidence).toContain('4시간에서 10분');
  expect(interview.details[0].evidence?.match(/\?/g)).toHaveLength(1);
  const ai = await ask('서채우 AI 평가에서 뭘 놓쳤어?');
  const report = ctx.entries.get('5')?.report;
  expect(ai.details[0].evidence).toBe(report?.evidence.limit);
  const prompt = await ask('그 사람이 AI한테 실제로 뭐라고 물어봤는데?');
  expect(prompt.details[0].evidence).toBe(report?.evidence.prompt);
  expect(fetch).toHaveBeenCalledTimes(2);
  const compared = await ask('강건빈이랑 조은수 프로젝트 차이가 뭐야?');
  const follow = await ask(
    '두 사람한테 각각 면접에서 물어볼 것 하나씩만 정해줘',
  );
  expect(compared.ids).toEqual(['1', '3']);
  expect(follow.ids).toEqual(compared.ids);
  for (const row of follow.details)
    expect(row.evidence).toContain('운영 ' + row.id);
  expect(fetch.mock.calls.every(([url]) => url.includes('/applicants/'))).toBe(
    true,
  );
});
it('대상 조회가 실패하면 앞서 본 다른 사람을 처리하지 않는다', async () => {
  const ask = conversation(context(rows));
  await ask('손원영 어떰?');
  await ask('없는이름 어떰?');
  const after = await ask('그 사람 합격시켜');
  expect(after.previewAction).toBeFalsy();
  expect(after.ids).toEqual([]);
});

it('현재 공고의 전체 검색과 지원자 순위는 공고 간 비교로 바뀌지 않는다', async () => {
  const ctx = context(rows);
  ctx.organization = { jobs: [job], people: ctx.people, events: [] };
  const ask = conversation(ctx);
  const best = await ask('이 공고에서 서류 점수가 가장 높은 사람 한 명 보여줘');
  expect(best.ids).toHaveLength(1);
  expect(best.pipeline).toBeUndefined();
  const age = await ask('현재 공고에서 면접 단계에 7일 이상 대기한 건수');
  expect(age.table?.rows).toEqual([
    ['면접', '0건', '6건'],
    ['합계', '0건', '6건'],
  ]);
});

it('개인 AI 평가와 주어 없는 재질문, 정정 요청을 같은 채점표로 답한다', async () => {
  const { completeSample } = await import('./remaining-reviews');
  const ctx = context([...rows, ['정지수', 'AI 평가', 72, 90, '모바일']]);
  const id = ctx.people.at(-1)!.id;
  const entry = ctx.entries.get(id)!;
  const report = completeSample(13, entry.report!)!;
  ctx.entries.set(id, { ...entry, report });
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(ctx);
  for (const q of [
    '정지수씨 AI 평가 어땠어?',
    '어땠냐고. 평가를 하라고',
    '뭔소리야.. 멍청아..',
  ]) {
    const result = await ask(q);
    expect(result.ids).toEqual([id]);
    expect(result.details[0].evidence).toContain(report.total + '점');
    expect(result.details[0].evidence).toContain('구현과 검증이 모두 강점');
    expect(result.details[0].evidence).toContain('보류 기한');
    expect(result.details[0].evidence).toContain('4개');
    expect(result.previewAction).toBeFalsy();
  }
  expect(fetch).not.toHaveBeenCalled();
  const all = await ask('전체 지원자는 몇 명이야?');
  expect(all.summary).toContain('13명');
  expect(all.reply).toContain('13명');
  expect(all.assessmentSubject).toBeUndefined();
  expect((await ask('서채우 AI 평가 어땠어?')).ids).toEqual(['5']);
  expect((await ask('그래서 어땠냐고')).ids).toEqual(['5']);
  expect((await ask('임하솔 AI 평가 어땠어?')).details[0].evidence).toContain(
    '아직 채점 결과가 없어서',
  );
});

it('서류 상위 500명은 점수순으로 보드에 선택하고 후속 이동은 현재 체크한 사람만 확인한다', async () => {
  const ctx = context([
    ...Array.from({ length: 4165 }, (_, i): TestRow => [
      '동명이인',
      '서류',
      i % 101,
    ]),
    ['미채점', '서류', null],
    ['면접자', '면접', 100],
  ]);
  const ask = conversation(ctx);
  const result = await ask('서류 상위 500명을 선택해줘');
  const top = ctx.people
    .slice(0, 4165)
    .sort((a, b) => b.screeningScore! - a.screeningScore!)
    .slice(0, 500);
  expect(result.boardSelection).toBe(true);
  expect(result.ids).toEqual(top.map((p) => p.id));
  expect(result.summary).toContain(top[499].screeningScore + '점');
  ctx.selected = new Set(result.ids);
  ctx.selected.delete(result.ids[0]);
  const action = await ask('이 사람들 AI 평가로 넘겨줘');
  expect(action.summary).toBeTruthy();
  expect(action.previewAction).toBe(true);
  expect(action.step.action).toBe('move');
  expect(action.ids).toEqual(result.ids.slice(1));
});
it('선택을 해제하면 앞선 명단으로 이동하지 않는다', async () => {
  const ask = conversation(context(rows));
  await ask('서류 상위 2명 선택해줘');
  const result = await ask('AI 평가로 넘겨줘');
  expect(result.previewAction).toBeFalsy();
  expect(result.ids).toEqual([]);
});
it('정량적으로 부족해도 다시 볼 사람은 선발선 아래에서 원문을 확인하고 기존 선택을 유지한다', async () => {
  const ctx = context([
    ['가나다', '서류', 90],
    ['김하늘', '서류', 70],
    ['이바다', '서류', 40],
    ['박산들', '서류', 30],
  ]);
  for (const p of ctx.people) p.id = crypto.randomUUID();
  const [first, second, third, fourth] = ctx.people;
  const evidence = '결제 중복 오류를 수정해 재발을 막았습니다.';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/search'))
        return Response.json({
          matches: [first.id, third.id],
          missing: [fourth.id],
          next: null,
        });
      expect(url.endsWith(third.id)).toBe(true);
      return Response.json({ applicationText: evidence });
    }),
  );
  const ask = conversation(ctx);
  ctx.selected = new Set((await ask('서류 상위 2명 선택해줘')).ids);
  const result = await ask(
    '그리고 정량적으로는 부족한데 검토할만한 사람이 있어?',
  );
  expect(result.summary).toContain('70점');
  expect(result.ids).toEqual([third.id]);
  expect(result.details[0].evidence).toContain(evidence);
  expect(result.reply).toBeUndefined();
  expect([...ctx.selected]).toEqual([first.id, second.id]);
});

it('이전 선택이 없으면 서류 평균 아래만 검사하고 본문 누락과 해당 사례 없음을 구분한다', async () => {
  const ctx = context([
    ['가나다', '서류', 90],
    ['김하늘', '서류', 40],
    ['이바다', '서류', null],
  ]);
  for (const p of ctx.people) p.id = crypto.randomUUID();
  const ask = conversation(ctx);
  const search = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ matches: [], missing: [ctx.people[1].id], next: null }),
    )
    .mockResolvedValueOnce(
      Response.json({ matches: [], missing: [], next: null }),
    );
  vi.stubGlobal('fetch', search);
  const question = '정량적으로는 부족한데 검토할만한 사람이 있어?';
  const missing = await ask(question);
  expect(missing.summary).toContain('65.0점');
  expect(missing.summary).toContain('본문이 비어');
  expect((await ask(question)).summary).toContain('사례를 찾지 못했어요');
});

it('개선하겠다는 포부는 직접 개선한 경험으로 추천하지 않는다', async () => {
  const ctx = context([
    ['김지수', '서류', 80],
    ['이민수', '서류', 40],
  ]);
  for (const p of ctx.people) p.id = crypto.randomUUID();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url.endsWith('/search')
          ? { matches: [ctx.people[1].id], missing: [], next: null }
          : {
              applicationText:
                '사용자 피드백을 바탕으로 개선해 나가고 싶습니다.',
            },
      ),
    ),
  );
  const result = await conversation(ctx)(
    '점수는 낮은데 다시 볼 만한 지원자 있어?',
  );
  expect(result.ids).toEqual([]);
  expect(result.summary).toContain('실제로');
});

it.each([
  '서류 500등까지 선택해',
  '서류 500위까지 선택해줘',
  '서류 1등부터 500등까지 체크해',
  '서류 상위 500명까지 선택해',
])('%s — 현재 서류 전형만 점수순으로 선택한다', async (question) => {
  const ctx = context(
    Array.from({ length: 1280 }, (_, i): TestRow => [
      '지원자' + i,
      i < 88 ? 'AI 평가' : '서류',
      i < 88 ? 100 : i % 99,
      undefined,
      '프로덕트 디자인',
    ]),
  );
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const result = await conversation(ctx)(question);
  expect(fetch).not.toHaveBeenCalled();
  expect(result.boardSelection).toBe(true);
  expect(result.ids).toEqual(
    ctx.people
      .filter((p) => p.stage === '서류')
      .sort((a, b) => b.screeningScore! - a.screeningScore!)
      .slice(0, 500)
      .map((p) => p.id),
  );
  expect(result.draft).toBeUndefined();
});

it('명단 선택을 모델이 출제로 잘못 분류해도 문제를 생성하지 않는다', async () => {
  const fetch = vi.fn(async () =>
    Response.json({ steps: [{ proposal: 'create' }] }),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await conversation(context(rows))(
    '서류 지원자를 적당히 선택해',
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(result.draft).toBeUndefined();
  expect(result.ids).toEqual([]);
});

it.each([
  ['서류 72점까지 선택해줘', ['0', '1', '2']],
  ['서류 점수가 72점 이상인 지원자를 선택해줘', ['0', '1', '2']],
  ['서류 72점 이하 선택해', ['1', '2', '3']],
  ['서류 72점 초과 선택', ['0']],
  ['서류 72점 미만 체크해', ['3']],
  ['서류 72점만 선택해', ['1', '2']],
  ['서류 80점부터 72점까지 선택', ['1', '2']],
] as const)(
  '%s — 점수 경계와 동점자를 정확히 반영한다',
  async (question, ids) => {
    const ctx = context([
      ['가', '서류', 90],
      ['나', '서류', 72],
      ['다', '서류', 72],
      ['라', '서류', 60],
      ['마', 'AI 평가', 82],
      ['바', '서류', null],
    ]);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const result = await conversation(ctx)(question);
    expect(fetch).not.toHaveBeenCalled();
    expect(result.boardSelection).toBe(true);
    expect(result.ids).toEqual(ids);
  },
);

it('서류 500등까지 선택한 뒤 AI 평가 이동 확인에 현재 선택한 500명만 보낸다', async () => {
  const ctx = context(
    Array.from({ length: 510 }, (_, i): TestRow => [
      '지원자' + i,
      '서류',
      i < 499 ? 75 : 68,
      undefined,
      '프로덕트 디자인',
    ]),
  );
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(ctx);
  const selected = await ask('서류 500등까지 선택해');
  expect(selected.ids).toHaveLength(500);
  expect(selected.summary).toContain('68점');
  ctx.selected = new Set(selected.ids);
  const move = await ask('AI 평가로 옮겨줘');
  expect(move.step).toMatchObject({ action: 'move', stage: '서류' });
  expect(move.previewAction).toBe(true);
  expect(move.ids).toEqual(selected.ids);
  expect(move.summary).toContain('AI 평가로 이동할 500명');
  expect(move.summary).toContain('‘500명 이동’을 눌러야');
  expect(move.step.from).toBe('selected');
  expect(ctx.people.every((person) => person.stage === '서류')).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

it('서류 500등까지 선택 후 옮기자는 조회 없이 체크한 500명의 이동 확인을 요청한다', async () => {
  const ctx = context(
    Array.from({ length: 1280 }, (_, i): TestRow => [
      '동명이인',
      '서류',
      i < 499 ? 75 : 69,
    ]),
  );
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(ctx);
  const selected = await ask('서류 500등까지 선택');
  expect(selected.ids).toHaveLength(500);
  ctx.selected = new Set(selected.ids);
  for (const send of [ask, conversation(ctx)]) {
    const move = await send('AI평가 스테이지로 옮기자.');
    expect(move.step.action).toBe('move');
    expect(move.previewAction).toBe(true);
    expect(move.ids).toEqual(selected.ids);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('전형 이동 후 선택이 해제돼도 직전 500명을 메일 대상으로 유지한다', async () => {
  const ctx = context(
    Array.from({ length: 510 }, (_, i): TestRow => [
      '지원자' + i,
      '서류',
      i % 101,
    ]),
  );
  const ask = conversation(ctx);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const selection = await ask('서류 500등까지 선택');
  ctx.selected = new Set(selection.ids);
  const move = await ask('AI평가 스테이지로 옮기자.');
  expect(move.previewAction).toBe(true);
  for (const p of ctx.people) if (ctx.selected.has(p.id)) p.stage = 'AI 평가';
  ctx.selected.clear();
  const result = await ask('이 사람들한테 메일 보내자');
  expect(result.mail).toBe(true);
  expect(result.ids).toEqual(selection.ids);
  expect(result.summary).toContain('500명');
  expect(result.summary).toContain('이메일 주소');
  expect(fetch).not.toHaveBeenCalled();
});
it('메일 대상은 현재 체크한 지원자로 한정하고 중복 주소와 누락을 구분한다', async () => {
  const ctx = context(rows);
  ctx.selected = new Set(['0', '1', '2']);
  ctx.people[0].email = 'hr@example.com';
  ctx.people[1].email = 'HR@example.com';
  ctx.people[3].email = 'other@example.com';
  const result = await conversation(ctx)('이 사람들한테 메일 보내자');
  expect(result.ids).toEqual(['0', '1', '2']);
  expect(result.summary).toContain('1개');
  expect(result.summary).toContain('1명');
  expect(result.summary).not.toContain('@');
});

it.each([
  '서류 하위 500명 선정하기',
  '서류 하위 500명 체크해줘',
  '서류 점수 낮은 순으로 500명 선택',
])(
  '%s — 하위 명단을 보드에 선택하고 다음 이동 확인에 사용한다',
  async (question) => {
    const ctx = context(
      Array.from({ length: 1280 }, (_, i): TestRow => [
        '동명이인',
        i === 0 ? 'AI 평가' : '서류',
        i === 1 ? null : i < 780 ? 90 : i === 780 ? 69 : 40,
      ]),
    );
    ctx.selected = new Set(['2']);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const ask = conversation(ctx);
    const result = await ask(question);
    expect(result.boardSelection).toBe(true);
    expect(result.ids).toEqual([
      ...Array.from({ length: 499 }, (_, i) => String(i + 781)),
      '780',
    ]);
    expect(result.summary).toContain('하위 500명');
    expect(result.summary).toContain('69점');
    ctx.selected = new Set(result.ids);
    const move = await ask('AI평가 스테이지로 옮기자.');
    expect(move.previewAction).toBe(true);
    expect(move.ids).toEqual(result.ids);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('이름으로 합불 추천을 요청하면 보드 선택과 무관하게 해당 지원자의 지원서와 응시 상태를 읽는다', async () => {
  const ctx = context([
    ['강건혁', 'AI 평가', 82, undefined, '프로덕트 디자인'],
    ['김서연', '서류', 91],
  ]);
  ctx.people[0].hasProfile = true;
  ctx.state = () => '미응시';
  ctx.people[0].inviteId = 'invite';
  const fetch = vi.fn(async () =>
    Response.json({
      profile: {
        rows: [
          {
            title: '포트폴리오',
            body: '배송비 안내 위치를 바꿨습니다.',
            points: 20,
            reason: '',
          },
        ],
      },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  for (const selected of [new Set<string>(), new Set(['1'])]) {
    ctx.selected = selected;
    const result = await conversation(ctx)('강건혁씨 합불 추천좀');
    expect(result.ids).toEqual(['0']);
    expect(result.step.action).toBe('none');
    expect(result.previewAction).toBeFalsy();
    expect(result.details[0].evidence).toContain('82점');
    expect(result.details[0].evidence).toContain('미응시');
    expect(result.details[0].evidence).toContain('배송비');
  }
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('합불 추천에서 동명이인은 구분하고 없는 이름은 다른 지원자로 대체하지 않는다', async () => {
  const ask = conversation(
    context([
      ['김수현', '서류', 80],
      ['김수현', 'AI 평가', 90],
    ]),
  );
  expect((await ask('김수현씨 합불 추천좀')).summary).toContain('동명이인');
  expect((await ask('김서준씨 합불 추천좀')).summary).toContain('찾지 못');
});

it('이력 열기는 AI 평가 단계에서도 모델 호출 없이 해당 지원서를 연다', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(
    context([['강건혁', 'AI 평가', 82, undefined, '프로덕트 디자인']]),
  );
  for (const question of [
    '강건혁씨 이력 띄워봐',
    '이 사람 이력서 열어줘',
    '강건혁 님의 지원서 원문 보여줘',
  ]) {
    const result = await ask(question);
    expect(result).toMatchObject({
      openApplication: true,
      ids: ['0'],
      summary: '',
    });
    expect(result.text).toBeUndefined();
    expect(result.reply).toBeUndefined();
  }
  expect((await ask('김없는씨 이력 띄워봐')).ids).toEqual([]);
  expect(await ask('익명으로 강건혁씨 이력 띄워봐')).toMatchObject({
    openApplication: false,
    ids: [],
    details: [],
  });
  expect(fetch).not.toHaveBeenCalled();
});

it('동명이인의 지원서는 한 명을 고르기 전까지 자동으로 열지 않는다', async () => {
  const ask = conversation(
    context([
      ['강건혁', '서류', 81],
      ['강건혁', 'AI 평가', 82],
    ]),
  );
  const result = await ask('강건혁씨 이력 띄워봐');
  expect(result.ids).toEqual(['0', '1']);
  expect(result.summary).toContain('동명이인');
  expect((await ask('두 번째 지원서 열어줘')).ids).toEqual(['1']);
});

it('서류 순위 표현이 달라도 같은 상위 729명을 바로 체크한다', async () => {
  const ctx = context([
    ...Array.from({ length: 1280 }, (_, i): TestRow => [
      '동명이인',
      '서류',
      i % 100,
    ]),
    ['다른전형', 'AI 평가', 100],
    ['미채점', '서류', null],
  ]);
  const ask = conversation(ctx);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const ranked = ctx.people
    .slice(0, 1280)
    .sort((a, b) => b.screeningScore! - a.screeningScore!)
    .map((p) => p.id);
  for (const q of [
    '자 서류 상위 729등 뽑아줘',
    '서류 상위 729등 선택해',
    '서류 729등 선택',
    '자, 서류 729위까지 선택해줘',
    '서류 상위 729명 선택',
  ]) {
    const r = await ask(q);
    expect(r.boardSelection, q).toBe(true);
    expect(r.ids, q).toEqual(ranked.slice(0, 729));
    expect(r.summary).toContain('상위 729명');
    ctx.selected = new Set(r.ids);
  }
  expect((await ask('AI평가 스테이지로 옮기자.')).ids).toEqual(
    ranked.slice(0, 729),
  );
  for (const q of [
    '서류 729등 한 명만 선택',
    '서류 729등만 선택',
    '서류 729위 한명 선택',
  ]) {
    const r = await ask(q);
    expect(r.ids, q).toEqual([ranked[728]]);
  }
  expect((await ask('서류 2000등 한 명만 선택')).ids).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

it('다른 명단을 조회한 뒤에도 대상이 생략된 이동은 현재 체크한 사람만 확인한다', async () => {
  const ctx = context([
    ['김민준', '서류', 99],
    ['김민준', '서류', 87],
    ['이수민', '서류', 84],
    ['최하나', '서류', 65],
  ]);
  const ask = conversation(ctx);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const result = await ask('서류 상위 3명 보여줘');
  expect(result.ids.length).toBeGreaterThan(1);
  ctx.selected = new Set(['0', '1', '3']);
  const next = await ask('Ai 평가로 넘겨');
  expect(next.ids).toEqual(['0', '1', '3']);
  expect(next.step.action).toBe('move');
  expect(next.previewAction).toBe(true);
  ctx.selected.delete('1');
  const retry = await ask('AI 평가로 넘겨줘');
  expect(retry.ids).toEqual(['0', '3']);
  expect((await ask('이수민 AI 평가로 넘겨')).ids).toEqual(['2']);
  expect(fetch).not.toHaveBeenCalled();
});

it('선택한 명단에 대한 보드 작업은 조회로 대체하지 않고 실행 대상을 전달한다', async () => {
  const ctx = context([
    ['강진수', '서류', 70],
    ['임하나', '서류', 90],
    ['권하나', 'AI 평가', 90],
  ]);
  const ask = conversation(ctx);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const selection = await ask('서류 전체 선택');
  expect(selection.boardSelection).toBe(true);
  expect(selection.ids).toEqual(['0', '1']);
  ctx.selected = new Set(selection.ids);
  for (const [q, action] of [
    ['CSV로 내보내줘', 'csv'],
    ['메모 추가해줘', 'note'],
    ['불합격 처리해줘', 'reject'],
    ['AI 평가로 넘겨', 'move'],
    ['다음 전형으로 이동해줘', 'move'],
  ]) {
    const r = await ask(q);
    expect(r.step.action, q).toBe(action);
    expect(r.previewAction, q).toBe(true);
    expect(r.ids, q).toEqual(['0', '1']);
  }
  expect(await ask('선택 해제해줘')).toMatchObject({
    boardSelection: true,
    ids: [],
  });
  ctx.selected = new Set(['2']);
  expect(await ask('AI 평가 배정해줘')).toMatchObject({
    ids: ['2'],
    previewAction: true,
    step: { action: 'invite' },
  });
  expect(await ask('서류로 돌려줘')).toMatchObject({
    ids: ['2'],
    previewAction: true,
    destination: '서류',
  });
  expect(await ask('최종 합격 처리해줘')).toMatchObject({
    ids: ['2'],
    previewAction: true,
    step: { action: 'accept' },
  });
  expect(fetch).not.toHaveBeenCalled();
});
it('메일은 현재 선택한 사람의 단계에 맞춰 초안을 미리 채운다', async () => {
  const ctx = context([
    ['지원자김', '서류', 80],
    ['지원자박', 'AI 평가', 90],
  ]);
  ctx.people[1].email = 'park@example.com';
  ctx.selected = new Set(['1']);
  const ask = conversation(ctx);
  await ask('서류 상위 1명 보여줘');
  const mail = await ask('메일 보내자');
  expect(mail.ids).toEqual(['1']);
  expect(mail.mailDraft?.subject).toContain('AI 평가');
  expect(mail.mailDraft?.body).toContain('응시 일정');
  expect(mail.mailDraft?.body).not.toContain('합격');
  const { composeLink } = await import('./agent-mail');
  const link = new URL(
    composeLink(['park@example.com'], '바꾼 제목', '첫 줄\n둘째 줄')!,
  );
  expect(link.searchParams.get('bcc')).toBe('park@example.com');
  expect(link.searchParams.get('subject')).toBe('바꾼 제목');
  expect(link.searchParams.get('body')).toBe('첫 줄\r\n둘째 줄');
  expect(
    composeLink(Array(729).fill('park@example.com'), '제목', '본문'),
  ).toBeUndefined();
  expect(composeLink([], '제목', '본문')).toBeUndefined();
});

it('모델이 직무를 추출한 작업도 보드 선택으로 연결하고 단순 질문에는 실행하지 않는다', async () => {
  const ctx = context(rows);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        steps: [{ stage: '서류', role: '백엔드', action: 'select' }],
      }),
    ),
  );
  const ask = conversation(ctx);
  const r = await ask('백엔드 직무의 서류 지원자를 선택해줘');
  expect(r.boardSelection).toBe(true);
  expect(r.ids).toEqual(
    ctx.people
      .filter((p) => p.stage === '서류' && p.position === '백엔드')
      .map((p) => p.id),
  );
  expect(
    (await ask('백엔드 직무의 서류 지원자를 어떻게 선택해?')).boardSelection,
  ).toBeFalsy();
});

it.each([
  'AI 평가 스테이지인 사람에게 면접 일정 조율 메일 보내기',
  'AI평가 단계에 있는 지원자들한테 면접 일정 조율 메일 보내줘',
  'ai 평가 전형 전체에게 면접 일정 안내 이메일 작성해줘',
])(
  '%s — 현재 전형으로 수신자를 정하고 메일 목적은 따로 적용한다',
  async (question) => {
    const ctx = context([
      ...Array.from({ length: 429 }, (_, i): TestRow => [
        '지원자' + i,
        'AI 평가',
        80,
      ]),
      ['김수연', '서류', 75],
      ['이수민', '면접', 85],
    ]);
    ctx.selected.add('429');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const ask = conversation(ctx);
    await ask('서류 상위 1명 선택');
    const mail = await ask(question);
    expect(mail.ids).toEqual(ctx.people.slice(0, 429).map((p) => p.id));
    expect(mail.summary).toContain('AI 평가');
    expect(mail.summary).toContain('429명');
    expect(mail.mailDraft?.subject).toContain('면접 일정');
    expect(mail.mailDraft?.body).toContain('날짜와 시간대');
    expect(mail.mailDraft?.body).not.toMatch(/통과|합격|포트폴리오|쿠폰|응시/);
    expect(mail.details).toEqual([]);
    expect(mail.previewAction).toBeFalsy();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('작업에 명시한 순서로 전형, 직무, 점수, 상위 인원을 적용하고 같은 명단을 재사용한다', async () => {
  const ctx = context([
    ['김하나', 'AI 평가', 93, 91, '모바일'],
    ['신유리', 'AI 평가', 87, 81],
    ['전은석', 'AI 평가', 86, 79],
    ['최하늘', '면접', 97, 99],
    ['한재영', 'AI 평가', 70, 77],
  ]);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const ask = conversation(ctx);
  const scope =
    'AI 평가 단계에서 백엔드 직무 중 서류 점수 80점 이상인 지원자 중 상위 2명';
  const mail = await ask(scope + '에게 면접 일정 조율 메일 보내줘');
  expect(mail.ids).toEqual(['1', '2']);
  expect(mail.mailDraft?.body).toContain('회신');
  expect((await ask(scope + ' CSV로 내보내줘')).ids).toEqual(mail.ids);
  const narrow = await ask(
    'AI 평가 단계에서 서류 상위 2명 중 백엔드 지원자에게 면접 일정 메일 보내기',
  );
  expect(narrow.ids).toEqual(['1']);
  const selected = await ask(
    'AI 평가 단계에서 채점 완료인 지원자 중 AI 점수 80점 이상 선택해줘',
  );
  expect(selected.boardSelection).toBe(true);
  expect(selected.ids).toEqual(['0', '1']);
  const none = await ask(
    'AI 평가 단계에서 서류 100점 이상인 사람에게 면접 일정 메일 보내기',
  );
  expect(none.ids).toEqual([]);
  expect(none.mailDraft).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});

it('선택과 안내 메일을 한 번에 요청해도 같은 ID를 쓰고 작성 모델에는 수신자 정보를 전송하지 않는다', async () => {
  const ctx = context([
    ['강지수', 'AI 평가', 90],
    ['조윤호', 'AI 평가', 70],
    ['김하연', '면접', 95],
  ]);
  ctx.people[0].email = 'candidate@example.com';
  const fetch = vi.fn(async (_url: string, _opts: RequestInit) =>
    Response.json({
      answer:
        '제목: 자료 제출 요청\n\n안녕하세요.\n포트폴리오를 회신해 주세요.\n감사합니다.',
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const mail = await conversation(ctx)(
    'AI 평가 단계에서 서류 80점 이상 선택하고 이 사람들에게 포트폴리오 제출 요청 메일 보내기',
  );
  expect(mail.ids).toEqual(['0']);
  expect(mail.boardSelection).toBe(true);
  expect(mail.mailDraft?.subject).toBe('자료 제출 요청');
  expect(mail.mailDraft?.body).toContain('포트폴리오');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0][1].body)).not.toMatch(
    /강지수|candidate@example.com/,
  );
});

it('서류 순위 이동과 우수자 메모 뒤 잔류자 메일·메모 요청을 서로 분리해 확인한다', async () => {
  const ctx = context(
    Array.from({ length: 1280 }, (_, i) => [
      '지원' + i,
      '서류',
      100 - Math.floor(i / 16),
    ]),
  );
  const ask = conversation(ctx);
  const q =
    '서류전형 500등까지 AI 평가로 옮기고 상위 100등은 메모에 서류전형 우수자임을 명시해.';
  const ids = ctx.people.map((p) => p.id);
  for (const tail of [
    '',
    ' 남은 사람들에게는 탈락 메일 보내.',
    ' 남은 사람들에게는 메모로 탈락 후보임을 적어둬.',
  ]) {
    const r = await ask(q + tail);
    expect(r.summary).toContain('500');
    expect(r.previewAction).toBe(true);
    expect(r.step.action).toBe('move');
    expect(r.ids).toEqual(ids.slice(0, 500));
    expect(r.batchMemo).toEqual({
      text: '서류전형 우수자',
      personIds: ids.slice(0, 100),
    });
    expect(r.rejectionIds).toEqual(
      tail.includes('메일') ? ids.slice(500) : undefined,
    );
    expect(r.remainingMemo).toEqual(
      tail.includes('후보')
        ? { text: '탈락 후보', personIds: ids.slice(500) }
        : undefined,
    );
  }
});
