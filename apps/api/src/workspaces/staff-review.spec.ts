import { afterEach, expect, test, vi } from 'vitest';
import type { WorkspaceChatLine } from '@project-c/contracts';
import { officeTurns } from './attempt-replay.js';
import { reviewHistory } from './conversation-review.js';
import {
  documentPrompts,
  prepareDocuments,
  scoreDocuments,
  documentNotes,
} from './document-review.js';

afterEach(() => vi.unstubAllEnvs());
const question =
  '문서를 수정할 때 다른 문서의 응답은 유지되고 적중 횟수도 그대로여야 하나요?';
const lines: WorkspaceChatLine[] = [
  { role: 'user', text: '파일을 읽어줘', sessionId: 'main', requestId: '1' },
  { role: 'me', text: question, person: 'a', quote: '인용문은 제외' },
  { role: 'staff', text: '고정 안내 원문', person: 'a' },
  { role: 'agent', text: '읽었습니다.', requestId: '1', sessionId: 'main' },
  {
    role: 'user',
    text: '다시 확인해줘',
    requestId: '2',
    sessionId: 'fork',
    previousTurn: 1,
  },
  { role: 'agent', text: '확인했어요.', requestId: '2', sessionId: 'fork' },
  { role: 'me', text: '그럼 변경된 문서만 지우면 되나요?', person: 'a' },
  { role: 'staff', text: '재확인', person: 'a' },
  {
    role: 'user',
    text: '구현해줘',
    requestId: '3',
    sessionId: 'fork',
    previousTurn: 2,
  },
  { role: 'agent', text: '완료', requestId: '3', sessionId: 'fork' },
];
test('담당자와 코딩 대화가 섞여도 이전 요청, 분기, 답변 도착 순서가 맞는다', () => {
  const { turns, partial } = officeTurns(lines);
  expect(partial).toBe(false);
  expect(reviewHistory(turns)).toMatchObject([
    { replyAfter: 2 },
    { turn: 2, channel: 'staff', reply: '고정 안내 원문' },
    { previousTurn: 1 },
    { channel: 'staff', previousTurn: 2 },
    { previousTurn: 3 },
  ]);
  const missing = officeTurns([
    lines[1],
    { role: 'staff', person: 'b', text: '다른 사람' },
  ]);
  expect(missing.partial).toBe(true);
  expect(missing.turns[0].reply).toBe('');
});
test('응시자가 물은 조건만 의도 근거로 사용하고 담당자 답과 인용문을 제외한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const { prompts } = documentPrompts({ lines, partial: false }, false);
  const ask = async (prompt: string) => {
    expect(prompt).not.toContain('고정 안내 원문');
    expect(prompt).not.toContain('인용문은 제외');
    if (prompt.includes('\nP')) {
      expect(prompt).toContain(question);
      expect(prompt).toContain('담당자에게_한_질문');
      return prompt.includes('\nP3') ? { A: 2, B: 2 } : { A: 0, B: 0 };
    }
    expect(prompt).not.toContain(question);
    return { A: 0, B: 0 };
  };
  const plan = await prepareDocuments(prompts, ask);
  const { office, grade } = await scoreDocuments(
    prompts,
    '서술형 답변',
    [{ text: 'print(1)', source: 'main.py', turn: 0 }],
    's',
    plan,
    ask,
  );
  expect(grade.scores).toEqual({ 의도: 54, 기술: 0, 인지: 0 });
  expect(office.checks[2].source).toBe('담당자 질문 2');
  expect(documentNotes(office, officeTurns(lines).turns)[0].turn).toBe(2);
});
test('기존 채점 기록의 코딩 발화 번호가 새 담당자 장면에 붙지 않는다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const { prompts } = documentPrompts(
    {
      lines: lines.filter((l) => l.role === 'user' || l.role === 'agent'),
      partial: false,
    },
    false,
  );
  const ask = async (p: string) =>
    p.includes('\nP') ? { A: 2, B: 2 } : { A: 0, B: 0 };
  const plan = await prepareDocuments(prompts, ask);
  const { office } = await scoreDocuments(prompts, '답안', [], 's', plan, ask);
  expect(documentNotes(office, officeTurns(lines).turns)[0].turn).toBe(3);
});
