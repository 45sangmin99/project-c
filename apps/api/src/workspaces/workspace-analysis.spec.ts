import { hash } from './workspace-policy.js';
import {
  SKILLS,
  asksForExample,
  coachingQuestion,
  needsDesignExample,
  ENROLLMENT_DESIGN,
} from '@project-c/contracts';
import { NoSuchKey } from '@aws-sdk/client-s3';
import { afterEach, expect, test, vi } from 'vitest';
import { feedbackInput, gradeRecord } from './raon-feedback.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceEvents } from './workspace-events.js';

const scores = {
  설계: 94,
  결과물: 81,
  '리소스 활용': 76,
  이해도: 84,
  검증: 53,
  소통: 87,
};
const model = {
  strength: {
    source: 'P1',
    reason:
      '절차를 세 단계로 나누어 구현 순서를 잡았어요. 누락되는 요구사항을 찾을 수 있어요.',
    repeat: '다른 작업에도 입력과 처리 순서를 나눠 적어 보세요.',
  },
  improvement: {
    source: 'P1',
    reason:
      '정상 신청 요청만으로는 동시 신청 시 결과가 제대로 저장되는지 알 수 없어요.',
    action:
      '마지막 한 자리를 두 명이 동시에 신청했을 때의 결과를 비교해 보세요.',
  },
  comparison:
    '기대하는 성공 건수를 먼저 명시하면 중복 확정을 바로 식별할 수 있어요.',
  suggestion:
    '수강신청 정원이 한 자리 남았을 때 두 학생이 동시에 신청하는 상황을 재현해 줘.',
  check: '성공 건수와 실제 등록된 인원이 각각 한 명인지 확인하세요.',
};
const call = {
  id: 'tool-one',
  type: 'function',
  function: { name: 'read_attempt_coaching', arguments: '{}' },
};
const feedback = {
  ...model,
  strength: {
    ...model.strength,
    skill: '설계',
    quote: '수강 신청을 세 단계로 나눠 주세요.',
  },
  improvement: {
    ...model.improvement,
    skill: '검증',
    quote: '수강 신청을 세 단계로 나눠 주세요.',
  },
};
const prompts = [
  { role: 'user', text: '수강 신청을 세 단계로 나눠 주세요.' },
] as const;
const root = 'workspaces/attempt/submissions/submission/';
function select(tool = call) {
  return Response.json({
    choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [tool] } }],
  });
}
function answer(data: unknown = model, finish = 'stop') {
  return Response.json({
    choices: [
      { finish_reason: finish, message: { content: JSON.stringify(data) } },
    ],
  });
}
function setup(state = 'SUBMITTED', problemId = 'musinsa') {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', 'fake-test-only');
  const fetcher = vi.fn(async (_url: string, options: RequestInit) =>
    JSON.parse(String(options.body)).tools ? select() : answer(),
  );
  vi.stubGlobal('fetch', fetcher);
  const records = new Map<string, Buffer>();
  const owned = vi.fn(async (userId: string, id: string) => {
    if (userId !== 'owner' || id !== 'attempt') throw new Error('다른 응시');
    return {
      state,
      id,
      problemId,
      submissionId: 'submission',
      submissionRef: root + 'manifest.json',
    };
  });
  const get = vi.fn(async (key: string) => {
    const value = records.get(key);
    if (!value)
      throw new NoSuchKey({
        $metadata: { httpStatusCode: 404 },
        message: 'missing',
      });
    return value;
  });
  const put = vi.fn(async (key: string, data: Buffer) => {
    records.set(key, data);
  });
  const history = vi.fn(async () => [
    ...prompts,
    { role: 'agent', text: '모델 응답' },
    { role: 'me', text: '담당자 질문' },
    { role: 'user', text: 'secret: private' },
    { role: 'user', text: 'name@example.com' },
  ]);
  const service = new WorkspaceAnalysisService(
    { owned } as unknown as WorkspaceStore,
    { get, put } as unknown as WorkspaceStorage,
    { history } as unknown as WorkspaceEvents,
  );
  return {
    service,
    fetcher,
    records,
    history,
    get,
    put,
    grade: (value: unknown = { scores }) =>
      records.set(root + 'assessment.json', Buffer.from(JSON.stringify(value))),
  };
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('소유권과 제출 상태를 확인한 뒤에만 채점 결과를 읽는다', async () => {
  const { service, get } = setup('RUNNING');
  await expect(service.read('other', 'attempt', true)).rejects.toThrow(
    '다른 응시',
  );
  await expect(service.read('owner', 'attempt', true)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

test('미채점과 조회, 키 미설정, 전 항목 동점은 모델을 호출하지 않는다', async () => {
  const { service, fetcher, history, grade } = setup();
  expect(await service.read('owner', 'attempt', true)).toEqual({
    state: 'pending',
  });
  grade();
  expect(await service.read('owner', 'attempt', false)).toEqual({
    state: 'available',
    scores,
  });
  vi.stubEnv('RAON_API_KEY', undefined);
  expect(await service.read('owner', 'attempt', true)).toEqual({
    state: 'disabled',
    scores,
  });
  grade({
    scores: Object.fromEntries(Object.keys(scores).map((s) => [s, 80])),
  });
  expect(await service.read('owner', 'attempt', true)).toMatchObject({
    state: 'balanced',
  });
  expect(history).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

test('동시 요청을 하나로 묶고 제출별로 저장한다. 재채점하면 이전 결과를 쓰지 않는다', async () => {
  const { service, grade, fetcher, put } = setup();
  grade();
  const read = () => service.read('owner', 'attempt', true);
  const results = await Promise.all([read(), read()]);
  expect(results[0]).toEqual({ state: 'complete', feedback, scores });
  expect(results[1]).toEqual(results[0]);
  expect(await service.read('owner', 'attempt', false)).toEqual(results[0]);
  expect(await read()).toEqual(results[0]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  const selection = JSON.parse(String(fetcher.mock.calls[0][1].body));
  expect(selection.tools).toMatchObject([
    { function: { name: call.function.name } },
  ]);
  expect(JSON.stringify(selection)).not.toContain(prompts[0].text);
  const sent = JSON.parse(String(fetcher.mock.calls[1][1].body));
  expect(sent.messages[3]).toMatchObject({
    role: 'tool',
    tool_call_id: call.id,
  });
  const context = JSON.parse(sent.messages[3].content);
  expect(context).toMatchObject({
    scores,
    targets: { strength: '설계', improvement: '검증' },
  });
  expect(context.prompts).toEqual([{ id: 'P1', text: prompts[0].text }]);
  expect(context.practiceGuide.example).toContain('중복 요청');
  expect(JSON.stringify(sent)).not.toContain('fake-test-only');
  expect(put).toHaveBeenCalledTimes(1);
  expect(JSON.parse(put.mock.calls[0][1].toString())).toEqual(feedback);
  expect(put.mock.calls[0][0]).toContain('feedback-v2-');
  grade({ scores: { ...scores, 설계: 92 } });
  expect(await service.read('owner', 'attempt', false)).toMatchObject({
    state: 'available',
  });
});

test('점수 범위와 모든 역량의 채점 완료를 검증하고, 이해도·결과물은 평가 근거를 요구한다', () => {
  expect(
    gradeRecord.safeParse({ scores: { ...scores, 소통: 101 } }).success,
  ).toBe(false);
  expect(gradeRecord.safeParse({ scores: { 설계: 50 } }).success).toBe(false);
  for (const skill of ['이해도', '결과물']) {
    const grade = gradeRecord.parse({ scores: { ...scores, [skill]: 0 } });
    expect(feedbackInput(grade, [...prompts])).toBeNull();
    const evidence = { [skill]: '예외 상황을 설명하지 못함' };
    expect(
      feedbackInput({ ...grade, evidence }, [...prompts])?.evidence.improvement,
    ).toBe(evidence[skill]);
  }
});

test('허용하지 않은 도구나 응시 교체 인자는 거부하고 다음 요청을 보내지 않는다', async () => {
  const { service, fetcher, put, grade } = setup();
  grade();
  for (const fn of [
    { ...call.function, name: 'other' },
    { ...call.function, arguments: '{"attemptId":"other"}' },
  ]) {
    fetcher.mockResolvedValueOnce(select({ ...call, function: fn }));
    await expect(service.read('owner', 'attempt', true)).rejects.toThrow(
      '피드백을 만들지 못했습니다',
    );
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(put).not.toHaveBeenCalled();
});
test('모델 오류·잘린 응답·근거 불일치 시 예전 점수는 유지하고 재시도한다', async () => {
  const { service, grade, fetcher, put } = setup();
  grade();
  fetcher
    .mockResolvedValueOnce(new Response('private', { status: 401 }))
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(answer(model, 'length'))
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(
      answer({ ...model, strength: { ...model.strength, source: 'P9' } }),
    );
  for (let i = 0; i < 3; i++) {
    await expect(service.read('owner', 'attempt', true)).rejects.toThrow(
      '피드백을 만들지 못했습니다',
    );
    expect(await service.read('owner', 'attempt', false)).toEqual({
      state: 'available',
      scores,
    });
  }
  expect(put).not.toHaveBeenCalled();
  expect(await service.read('owner', 'attempt', true)).toEqual({
    state: 'complete',
    feedback,
    scores,
  });
});
test('역질문 평가는 프롬프트 추측을 허용하지 않고 채점 근거에 연결한다', async () => {
  const { service, grade, fetcher } = setup();
  grade({
    scores: { ...scores, 이해도: 45 },
    evidence: { 이해도: '동시 요청 처리 이유를 설명하지 못함' },
  });
  await expect(service.read('owner', 'attempt', true)).rejects.toThrow();
  fetcher.mockResolvedValueOnce(select()).mockResolvedValueOnce(
    answer({
      ...model,
      improvement: {
        ...model.improvement,
        source: 'grade',
        quote: prompts[0].text,
      },
    }),
  );
  const result = await service.read('owner', 'attempt', true);
  expect(result).toMatchObject({
    feedback: { improvement: { source: 'grade', skill: '이해도' } },
  });
  if (result.state === 'complete')
    expect(result.feedback.improvement.quote).toBeUndefined();
});
test('모델이 만든 인용문은 원문과 일치할 때만 남긴다', async () => {
  const { service, grade, fetcher } = setup();
  grade();
  fetcher.mockResolvedValueOnce(select()).mockResolvedValueOnce(
    answer({
      ...model,
      strength: { ...model.strength, quote: '세 단계로 나눠' },
      improvement: { ...model.improvement, quote: '원문에 없는 문장' },
    }),
  );
  expect(await service.read('owner', 'attempt', true)).toMatchObject({
    feedback: {
      strength: { quote: '세 단계로 나눠' },
      improvement: { quote: prompts[0].text },
    },
  });
});

test('프롬프트가 여러 개면 지정된 번호에서만 인용하고 불분명한 문장은 생략한다', async () => {
  const { service, grade, fetcher, history } = setup();
  grade();
  history.mockResolvedValueOnce([
    { role: 'user', text: '제목을 적어 줘. 배경은 흰색으로 설정해 줘.' },
    { role: 'user', text: '메뉴를 만들어 줘. 정상 신청 요청만 처리해 줘.' },
  ]);
  fetcher.mockResolvedValueOnce(select()).mockResolvedValueOnce(
    answer({
      ...model,
      strength: { ...model.strength, quote: '메뉴를 만들어 줘.' },
      improvement: {
        ...model.improvement,
        source: 'P2',
        quote: '가'.repeat(130),
      },
    }),
  );
  const result = await service.read('owner', 'attempt', true);
  expect(result).toMatchObject({
    feedback: {
      improvement: { source: 'P2', quote: '정상 신청 요청만 처리해 줘.' },
    },
  });
  if (result.state === 'complete')
    expect(result.feedback.strength.quote).toBeUndefined();
});

const middle = {
  skill: '리소스 활용',
  question: '리소스 활용은 어떤 표현을 고치면 될까?',
} as const;
const chatResult = {
  source: 'P2',
  quote: '같은 파일을 매번 다시 읽어 줘',
  reason: '같은 파일을 반복해서 읽어 달라고 요청해 처리 비용이 늘 수 있어요.',
  action: '공통 자료를 한 번 읽고 학과별로 나눠 보세요.',
  suggestion: '학과별 신청 통계는 공통 파일을 한 번만 읽고 집계해 줘.',
};
test('기존 dev 설정에도 실제 평가 전에는 점수와 질문을 제공하지 않는다', async () => {
  const { service, grade, get, fetcher, history, put } = setup();
  vi.stubEnv('WEB_ORIGIN', 'http://web-test:3000');
  vi.stubEnv('DEMO_MODE', 'true');
  for (const generate of [false, true, false])
    expect(await service.read('owner', 'attempt', generate)).toEqual({
      state: 'pending',
    });
  await expect(service.ask('owner', 'attempt', middle)).rejects.toThrow();
  await expect(service.read('other', 'attempt', false)).rejects.toThrow();
  get.mockRejectedValueOnce(new Error('AccessDenied'));
  await expect(service.read('owner', 'attempt', false)).rejects.toThrow(
    'AccessDenied',
  );
  grade();
  expect(await service.read('owner', 'attempt', false)).toEqual({
    state: 'available',
    scores,
  });
  expect(fetcher).not.toHaveBeenCalled();
  expect(history).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

test('중간 점수의 질문은 해당 역량만 MCP로 전달하고 해당 프롬프트의 원문을 인용한다', async () => {
  const { service, grade, history, fetcher, put } = setup();
  grade({ scores, evidence: { 이해도: '채점 시 확인한 별도 역질문 기록' } });
  history.mockResolvedValueOnce([
    {
      role: 'user',
      text: '대학교 수강신청의 정원과 대기 명단을 따로 관리해 줘.',
    },
    { role: 'user', text: '학과별로 같은 파일을 매번 다시 읽어 줘.' },
    { role: 'user', text: '빈 강의에 신청한 사람 한 명만 테스트해 줘.' },
  ]);
  fetcher
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(answer(chatResult));
  const reply = await service.ask('owner', 'attempt', {
    ...middle,
    previous: '어떤 자료가 필요할까?',
  });
  expect(reply).toEqual({
    state: 'answered',
    skill: middle.skill,
    ...chatResult,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  const context = JSON.parse(
    JSON.parse(String(fetcher.mock.calls[1][1].body)).messages[3].content,
  );
  expect(context).toMatchObject({
    score: 76,
    ...middle,
    previous: '어떤 자료가 필요할까?',
    evidence: null,
  });
  expect(context).not.toHaveProperty('scores');
  expect(context).not.toHaveProperty('targets');
  expect(context.prompts).toEqual([
    { id: 'P2', text: '학과별로 같은 파일을 매번 다시 읽어 줘.' },
  ]);
  const format = JSON.parse(
    String(fetcher.mock.calls[1][1].body),
  ).response_format;
  expect(format.json_schema.schema.properties.source.enum).toEqual([
    'P2',
    'none',
  ]);
  expect(put).not.toHaveBeenCalled();
});
test('다른 사용자, 미채점, 임의 점수, 인증값과 근거 없는 역질문은 외부에 보내지 않는다', async () => {
  const { service, grade, history, fetcher } = setup();
  expect(coachingQuestion.safeParse({ ...middle, scores }).success).toBe(false);
  expect(
    coachingQuestion.safeParse({ ...middle, question: '   ' }).success,
  ).toBe(false);
  await expect(service.ask('other', 'attempt', middle)).rejects.toThrow();
  await expect(service.ask('owner', 'attempt', middle)).rejects.toThrow();
  grade();
  await expect(
    service.ask('owner', 'attempt', { ...middle, question: 'api_key=테스트' }),
  ).rejects.toThrow();
  for (const skill of ['이해도', '결과물'] as const) {
    expect(await service.ask('owner', 'attempt', { ...middle, skill })).toEqual(
      { state: 'insufficient', skill },
    );
  }
  expect(history).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
test('역질문에 대한 답은 채점 근거만 사용하고 허위 인용은 제거한다', async () => {
  const { service, grade, history, fetcher } = setup();
  grade({
    scores,
    evidence: { 이해도: '요청이 겹쳤을 때의 처리 과정을 설명하지 못함' },
  });
  fetcher
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(answer({ ...chatResult, source: 'grade' }));
  const result = await service.ask('owner', 'attempt', {
    skill: '이해도',
    question: '무엇을 더 설명해야 할까?',
  });
  expect(result).toMatchObject({
    state: 'answered',
    source: 'grade',
    skill: '이해도',
  });
  if (result.state === 'answered') expect(result.quote).toBeUndefined();
  expect(history).not.toHaveBeenCalled();
});
test('잘못된 근거 번호는 거절하고, 재시도 후 관련 근거가 없으면 일반 예시로 처리한다', async () => {
  const { service, grade, fetcher } = setup();
  grade();
  fetcher
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(answer(chatResult))
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(answer({ ...chatResult, source: 'none' }));
  await expect(service.ask('owner', 'attempt', middle)).rejects.toThrow();
  expect(await service.ask('owner', 'attempt', middle)).toEqual({
    state: 'insufficient',
    skill: middle.skill,
  });
});

const exampleCall = {
  ...call,
  function: { name: 'read_high_score_example', arguments: '{}' },
};
const exampleReply = {
  solution:
    '학생과 강좌를 같은 순서로 잠근 뒤 잔여 좌석을 확인하고 신청과 정원 변경을 함께 확정해요.',
  reason:
    '마지막 한 자리를 두 요청이 함께 읽고 모두 성공하는 상황을 막을 수 있어요.',
  suggestion:
    '신청 시 학점과 강의 시간을 점검하고 실패할 때는 변경한 내용을 함께 되돌려 줘.',
  check:
    '잔여 한 자리에 학생 100명이 동시에 요청하면 신규 등록이 한 건인지 확인해요.',
};
const exampleQuestion = {
  skill: '설계',
  question: '설계에 대한 고득점 풀이 예시를 알려줘',
} as const;

test('고득점 예시에는 설계 지침만 전달하고 개인 점수와 대화는 보내지 않는다', async () => {
  const { service, grade, history, fetcher, put } = setup();
  grade({
    scores: { ...scores, 설계: 68 },
    evidence: { 설계: '개인 채점 근거' },
  });
  fetcher
    .mockResolvedValueOnce(select(exampleCall))
    .mockResolvedValueOnce(answer(exampleReply));
  const answerData = await service.ask('owner', 'attempt', {
    ...exampleQuestion,
    previous: '직전 개인 질문',
  });
  expect(answerData).toEqual({
    ...exampleReply,
    skill: '설계',
    scope: 'problem',
    state: 'example',
  });
  expect(history).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(2);
  const first = JSON.parse(String(fetcher.mock.calls[0][1].body));
  expect(
    first.tools.map(
      (tool: { function: { name: string } }) => tool.function.name,
    ),
  ).toEqual(['read_high_score_example']);
  const second = JSON.parse(String(fetcher.mock.calls[1][1].body));
  expect(second.messages[3].role).toBe('tool');
  const content = JSON.parse(second.messages[3].content);
  expect(content).toMatchObject({
    ...exampleQuestion,
    problem: '대학교 수강신청 시스템',
    source: '연습용 가상 사례',
  });
  expect(content.example).toContain('트랜잭션');
  expect(content.check).toContain('100명');
  expect(content.promptExample).toContain('정원은 고정');
  expect(content.rationale).toContain('교착 상태');
  for (const prop of [
    'score',
    'scores',
    'evidence',
    'prompts',
    'previous',
    'problemId',
  ])
    expect(content).not.toHaveProperty(prop);
});

test('별도 채점 근거가 없는 역량도 여섯 종류 모두 가상 예시를 조회할 수 있다', async () => {
  const { service, grade, fetcher, history } = setup('SUBMITTED', 'unknown');
  grade();
  for (const skill of SKILLS) {
    fetcher
      .mockResolvedValueOnce(select(exampleCall))
      .mockResolvedValueOnce(answer(exampleReply));
    const result = await service.ask('owner', 'attempt', {
      skill,
      question: skill + ' 모범 답안 보여줘',
    });
    expect(result).toMatchObject({ state: 'example', skill, scope: 'general' });
    const body = JSON.parse(String(fetcher.mock.calls.at(-1)?.[1].body));
    expect(JSON.parse(body.messages[3].content)).toMatchObject({
      problem: null,
      skill,
    });
  }
  expect(history).not.toHaveBeenCalled();
});

test('다른 도구 호출, 임의 인자와 불완전한 예시 응답을 거부한다', async () => {
  const { service, grade, fetcher } = setup();
  grade();
  fetcher
    .mockResolvedValueOnce(select())
    .mockResolvedValueOnce(
      select({
        ...exampleCall,
        function: { ...exampleCall.function, arguments: '{"skill":"소통"}' },
      }),
    )
    .mockResolvedValueOnce(select(exampleCall))
    .mockResolvedValueOnce(answer({ solution: '내용 누락' }));
  for (let i = 0; i < 3; i++)
    await expect(
      service.ask('owner', 'attempt', exampleQuestion),
    ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(4);
});

test('개인 점수 질문과 고득점 사례 요청을 구별한다', () => {
  for (const question of [
    '고득점자들은 어떻게 설계했어?',
    '설계에 대한 고득점 풀이 예시를 알려줘',
    '검증 모범 풀이 보여줘',
    '높은 점수를 받는 소통 예시는?',
  ])
    expect(asksForExample(question)).toBe(true);
  for (const question of [
    '내 설계 점수가 높은 이유가 뭐야?',
    '설계 고득점 예시 말고 내 기록을 봐줘',
    '설계가 76점인 이유가 뭐야?',
  ])
    expect(asksForExample(question)).toBe(false);
});

test('수강신청 예시가 고정 정원과 신청 인원을 혼동할 때만 안내 예시로 대체한다', () => {
  const response = {
    state: 'example',
    skill: '설계',
    scope: 'problem',
    ...ENROLLMENT_DESIGN,
  } as const;
  expect(needsDesignExample(response)).toBe(false);
  const invalid = {
    ...response,
    suggestion: '신청 내역과 정원 변경 사항을 함께 확정해 주세요.',
  };
  expect(needsDesignExample(invalid)).toBe(true);
  expect(needsDesignExample({ ...invalid, scope: 'general' })).toBe(false);
});

const functionalKey = root + 'grading/functional-v1.json';
const receipt = {
  protocol: 'functional-v1',
  problemId: 'musinsa',
  attemptId: 'attempt',
  submissionId: 'submission',
  gradedAt: '2026-12-01T12:00:00+00:00',
  evidence: { hidden: 'internal' },
};
test.each([
  ['NO_RUNNABLE_FILES', 'no-files'],
  ['UNSUPPORTED_LAYOUT', 'layout'],
  ['JVM_REQUIRED', 'runtime'],
  ['GUEST_MEMORY', 'unverified'],
])(
  '검토 대상 %s는 점수와 내부 정보를 노출하지 않는다',
  async (reason, expected) => {
    const { service, records, fetcher, grade } = setup();
    records.set(
      functionalKey,
      Buffer.from(JSON.stringify({ ...receipt, status: 'REVIEW', reason })),
    );
    expect(await service.read('owner', 'attempt', true)).toEqual({
      state: 'review',
      reason: expected,
    });
    expect(fetcher).not.toHaveBeenCalled();
    grade();
    expect(await service.read('owner', 'attempt', false)).toEqual({
      state: 'available',
      scores,
    });
  },
);
test.each([
  [80, 63, 'PARTIAL'],
  [100, 0, 'COMPLETE'],
  [100, 87, 'COMPLETE'],
])(
  '확인한 배점 %i를 유지하며 역량 점수로 환산하지 않는다',
  async (observed, points, status) => {
    const { service, records, fetcher } = setup();
    records.set(
      functionalKey,
      Buffer.from(
        JSON.stringify({
          ...receipt,
          status,
          base: { points, observed, total: 100 },
        }),
      ),
    );
    expect(await service.read('owner', 'attempt', false)).toEqual({
      state: 'functional',
      points,
      observed,
      total: 100,
    });
    expect(fetcher).not.toHaveBeenCalled();
  },
);
test.each([
  { attemptId: 'other' },
  { submissionId: 'other' },
  { protocol: 'v2' },
  { problemId: 'other' },
  { status: 'PARTIAL', base: { points: 80, observed: 10, total: 100 } },
  { status: 'COMPLETE', base: { points: 60, observed: 90, total: 100 } },
])('다른 제출이나 잘못된 기능 결과를 거부한다', async (patch) => {
  const { service, records } = setup();
  records.set(
    functionalKey,
    Buffer.from(JSON.stringify({ ...receipt, status: 'REVIEW', ...patch })),
  );
  await expect(service.read('owner', 'attempt', false)).rejects.toThrow();
});
test('다른 과제에 수강 신청 전용 파일을 조회하지 않는다', async () => {
  const { service, get } = setup('SUBMITTED', 'another');
  expect(await service.read('owner', 'attempt', false)).toEqual({
    state: 'pending',
  });
  expect(get).toHaveBeenCalledTimes(1);
});

test('기존 오픈서베이 Pi 제출에서 모든 대화와 서술형 네 문항을 각각 복기하고 다시 열 때 결과를 재사용한다', async () => {
  const { records } = setup('SUBMITTED', 'opensurvey-list');
  vi.stubEnv('WORKSPACE_ENVIRONMENT', 'dev');
  vi.stubEnv('SPHINX_DOCUMENT_GRADE_KEY', 'test');
  vi.stubEnv('AI_GATEWAY_URL', 'https://gateway.example.test/v1');
  vi.stubEnv('AI_GATEWAY_KEY', 'test');
  const answers = [
    '제휴사 지연',
    '정렬 순서\n\n3. 근거',
    '종료 처리',
    '대안 비교',
  ];
  const questions = answers.map((_, i) => '사례 ' + i);
  const bytes = Buffer.from(JSON.stringify({ answers }));
  const designHash = hash(bytes);
  records.set(root + 'design-' + designHash + '.json', bytes);
  const report = {
    scores: { 기술: 10, 의도: 10, 인지: 10 },
    feedback: { 기술: '가', 의도: '나', 인지: '다' },
    summary: '기록',
    next: '다음',
    interviewQuestion: questions.join('\n'),
    designHash,
  };
  const saved = {
    report,
    answer: answers.map((t, i) => i + 1 + '. ' + t).join('\n\n'),
    file: 'Survey.kt',
  };
  const store = {
    owned: async () => ({
      id: 'attempt',
      problemId: 'opensurvey-list',
      provider: 'pi',
      state: 'SUBMITTED',
      submissionRef: root + 'manifest.json',
      submissionId: 'submission',
    }),
    db: { select: () => ({ from: () => ({ where: async () => [saved] }) }) },
  };
  const storage = {
    get: async (k: string) => {
      if (records.has(k)) return records.get(k);
      throw new NoSuchKey({
        $metadata: { httpStatusCode: 404 },
        message: 'missing',
      });
    },
    put: async (k: string, b: Buffer) => records.set(k, b),
    manifest: async () => ({ files: [{ path: 'Survey.kt', size: 40 }] }),
    open: async () => ({ text: 'fun surveys() = listOf(300,200)' }),
  };
  const events = {
    conversation: async () => ({
      lines: ['목록 읽기', '정렬 기준 바꾸기'].map((text, i) => ({
        role: 'user',
        requestId: String(i),
        text,
      })),
    }),
  };
  const run = () =>
    new WorkspaceAnalysisService(
      store as unknown as WorkspaceStore,
      storage as unknown as WorkspaceStorage,
      events as unknown as WorkspaceEvents,
    ).replayTurns('owner', 'attempt');
  const send = vi.fn(async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    const fields = { title: '동작', review: '결과', retry: '' };
    if (body.model === 'gpt-6.2-sol')
      return answer({
        notes: [1, 2].map((turn) => ({
          ...fields,
          turn,
          effect: turn === 1 ? 'progressed' : 'narrowed',
        })),
      });
    const item = JSON.parse(body.messages[0].content.split('\n').at(-1));
    expect(item.question).toBe(questions[answers.indexOf(item.answer)]);
    expect(item.code[0][1]).toContain('fun surveys');
    return answer({ ...fields, review: item.answer, kind: 'reasoned' });
  });
  vi.stubGlobal('fetch', send);
  const result = await run();
  await vi.waitFor(() => expect(result.done).toBe(true));
  expect(result.notes.map((n) => n.mark)).toEqual(['✓', '!']);
  expect(answers.map((_, i) => result.answers?.[i]?.review)).toEqual(answers);
  expect(await run()).toEqual(result);
  expect(send).toHaveBeenCalledTimes(5);
});
