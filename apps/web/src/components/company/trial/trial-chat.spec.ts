import { afterEach, expect, test, vi } from 'vitest';
import { askRaon, ChatUnavailable } from './trial-chat';
import { askAssistant, makeTrace } from './trial-records';

const problem = {
  id: 'p1',
  title: '업무 보고',
  scenario: '변경 사항을 전달합니다.',
  instructions: '원본을 확인하세요.',
  resources: [
    {
      name: '공지.txt',
      content: '검토 일정은 9시입니다.',
      private: '제외할 필드',
    },
  ],
  requirements: ['마감 준수'],
  deliverables: ['최종 보고서'],
  hiddenConditions: ['비공개 조건'],
};
const question = '누가 확인해야 하나요?';

afterEach(() => vi.unstubAllGlobals());

test('모의 대화는 전송하지 않고 Raon 요청에는 현재 문제의 공개 항목과 최근 네 문답만 담는다', async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({ answer: '담당자에게 확인하세요.', model: 'test-raon' }),
    );
  vi.stubGlobal('fetch', fetchMock);
  const turns = Array.from({ length: 5 }, (_, i) =>
    askAssistant(problem, '질문 ' + i),
  );
  const traces = [
    ...turns.flat(),
    ...askAssistant({ ...problem, id: 'p2' }, '다른 문제'),
    makeTrace(problem, {
      actor: 'applicant',
      type: 'file-edit',
      input: '편집',
      output: '미완성 초안',
    }),
    makeTrace(problem, {
      actor: 'applicant',
      type: 'prompt',
      input: '미완료 질문',
      output: '',
    }),
  ];
  expect(fetchMock).not.toHaveBeenCalled();
  const { signal } = new AbortController();
  const [prompt, answer] = await askRaon({ problem, question, signal, traces });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe('/api/company/model');
  expect(options?.method).toBe('POST');
  expect(options?.signal).toBe(signal);
  expect(JSON.parse(String(options?.body))).toEqual({
    mode: 'chat',
    title: problem.title,
    instructions:
      '변경 사항을 전달합니다.\n원본을 확인하세요.\n마감 준수\n최종 보고서',
    resources: [{ name: '공지.txt', content: '검토 일정은 9시입니다.' }],
    question,
    history: turns
      .slice(1)
      .map(([q, a]) => ({ question: q.input, answer: a.output })),
  });
  expect(prompt).toMatchObject({
    type: 'prompt',
    actor: 'applicant',
    input: question,
  });
  expect(answer).toMatchObject({
    type: 'response',
    actor: 'ai',
    parentId: prompt.id,
    input: 'test-raon',
    output: '담당자에게 확인하세요.',
  });
  expect(Date.parse(answer.timestamp)).toBeGreaterThanOrEqual(
    Date.parse(prompt.timestamp),
  );
});

test('미설정, 오류, 잘못된 응답을 성공한 대화로 기록하지 않고 다시 시도할 수 있다', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ answer: ' ' }))
      .mockResolvedValueOnce(Response.json({ answer: '재시도 성공' })),
  );
  const request = {
    problem,
    question,
    traces: [],
    signal: new AbortController().signal,
  };
  await expect(askRaon(request)).rejects.toBeInstanceOf(ChatUnavailable);
  await expect(askRaon(request)).rejects.toThrow();
  await expect(askRaon(request)).rejects.toThrow();
  expect((await askRaon(request))[1].output).toBe('재시도 성공');
});

test('응시 종료나 문제 이동으로 취소하면 늦게 도착한 응답도 사용하지 않는다', async () => {
  const controller = new AbortController();
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
    controller.abort();
    return Response.json({ answer: '늦은 답변' });
  });
  vi.stubGlobal('fetch', fetchMock);
  const request = { problem, question, traces: [], signal: controller.signal };
  await expect(askRaon(request)).rejects.toMatchObject({ name: 'AbortError' });
  await expect(askRaon(request)).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
