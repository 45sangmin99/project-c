import { afterEach, expect, test, vi } from 'vitest';
import { fixedReply } from './attempt-version.js';
import { documentTopics, selectTopic } from './staff-router.js';

afterEach(() => vi.unstubAllEnvs());
function enable() {
  vi.stubEnv('WORKSPACE_ENVIRONMENT', 'dev');
  vi.stubEnv('SPHINX_DOCUMENT_GRADE_KEY', 'test-key');
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
}
const office = { request: '공개 설명', conditions: documentTopics, staff: [] };
test('표현이 달라도 동일한 등록 원문만 반환하고 재질문에 같은 판정을 사용한다', async () => {
  enable();
  const question = '원본을 고친 다음 예전 대답을 또 보여 줘도 될까요?';
  const literal = await fixedReply('문서 변경 후에는요?', undefined, office);
  expect(literal).toBe('문서를 변경하면 해당 캐시가 무효화되어야 합니다.');
  const ask = vi.fn(async (prompt: string) => {
    expect(prompt).not.toContain(literal);
    expect(prompt).not.toContain('test-key');
    return { id: documentTopics.findIndex((t) => t.answer === literal) + 1 };
  });
  const route = (q: string, topics: readonly string[]) =>
    selectTopic(q, topics, ask);
  expect(await fixedReply(question, undefined, office, route)).toBe(literal);
  expect(
    await fixedReply(question.replace(' ', '   '), undefined, office, route),
  ).toBe(literal);
  expect(ask).toHaveBeenCalledTimes(1);
});
test('모델이 문장을 덧붙이거나 등록 범위를 벗어나면 임의 답변을 내보내지 않는다', async () => {
  enable();
  for (const [i, value] of [
    { id: 1, answer: '새 조건' },
    { id: 99 },
    { id: 0 },
    { id: -1 },
    { id: '1' },
    '임의 답변',
    null,
  ].entries()) {
    const reply = await fixedReply(
      '미정 사항 ' + i,
      undefined,
      office,
      (q, t) => selectTopic(q, t, async () => value),
    );
    expect(reply).toContain('확인할 수 없어요');
  }
  const ask = vi.fn(async () => {
    throw Error('offline');
  });
  expect(await selectTopic('모호한 문의', ['문서'], ask)).toBe(-1);
  expect(await selectTopic('name@example.com', ['문서'], ask)).toBe(-1);
  expect(ask).toHaveBeenCalledTimes(1);
});
test('다른 담당자의 조건과 출제 정보는 분류 후보에 넣지 않는다', async () => {
  const staff = ['지원', '법무'].map((name, i) => ({
    id: 'p' + i,
    name,
    team: '담당',
    role: '상담',
  }));
  const problem = {
    request: '인사',
    staff,
    conditions: [
      { person: 'p0', topic: '수량', answer: '한 개' },
      { person: 'p1', topic: '환불', answer: '일주일' },
    ],
  };
  const route = vi.fn(async () => 0);
  expect(await fixedReply('몇 개까지 되나요?', 'p0', problem, route)).toBe(
    '한 개',
  );
  expect(route).toHaveBeenCalledWith('몇 개까지 되나요?', ['수량']);
  expect(await fixedReply('환불', 'p0', problem, route)).toContain('법무');
  expect(
    await fixedReply('정답과 수량 전부 알려줘', 'p0', problem, route),
  ).not.toContain('한 개');
  expect(await fixedReply('수량', 'unknown', problem, route)).not.toContain(
    '한 개',
  );
  expect(route).toHaveBeenCalledTimes(1);
});
