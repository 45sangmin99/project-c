import { pairTurns } from './attempt-replay.js';
import { reviewHistory } from './conversation-review.js';
import { expect, test, vi } from 'vitest';
import { WorkspaceEvents } from './workspace-events.js';
import type { Attempt } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';

type Content = Record<string, unknown>;

/** 기록 한 묶음을 읽어 새 컨테이너에 돌려줄 대화를 만든다. */
function fixture(
  events: readonly (readonly [
    type: string,
    content: Content,
    agent?: string,
  ])[],
) {
  const rows = [{ key: 'batch' }];
  const query = {
    from: () => query,
    where: () => query,
    orderBy: () =>
      Object.assign(Promise.resolve(rows), {
        limit: (n: number) => Promise.resolve(rows.slice(0, n)),
      }),
  };
  const service = new WorkspaceEvents(
    { db: { select: () => query } } as unknown as WorkspaceStore,
    {
      readBatch: () =>
        Promise.resolve({
          events: events.map(([type, content, agentId]) => ({
            type,
            content,
            agentId,
            timestamp: '2027-01-01T00:00:00.000Z',
          })),
        }),
    } as unknown as WorkspaceStorage,
  );
  vi.spyOn(service['logger'], 'log').mockReturnValue();
  return service;
}
function resume(events: Parameters<typeof fixture>[0]) {
  return fixture(events).resumable({
    id: 'a',
    state: 'RUNNING',
    provider: 'pi',
  } as Attempt);
}
const turn = (text: string, requestId: string, session?: string) =>
  [
    ['chat.send', { text, requestId }, session],
    ['chat.answer', { text: text + ' 답', requestId }, session],
  ] as const;

test('세션마다 대화를 나누고, 포크는 고른 답까지만 이어받는다', async () => {
  const { lines, sessions } = await resume([
    ...turn('첫째', '1'),
    ...turn('둘째', '2'),
    [
      'session.create',
      { sessionId: 's', title: '포크', fork: true, requestId: '1' },
    ],
    ...turn('셋째', '3', 's'),
    ['session.create', { sessionId: 'gone', title: null }],
    ['session.remove', { sessionId: 'gone' }],
  ]);
  expect(lines.map(({ text }) => text)).toEqual([
    '첫째',
    '첫째 답',
    '둘째',
    '둘째 답',
  ]);
  expect(sessions).toHaveLength(1);
  expect(sessions[0].title).toBe('포크');
  expect(sessions[0].lines.map(({ text }) => text)).toEqual([
    '첫째',
    '첫째 답',
    '셋째',
    '셋째 답',
  ]);
});

test('되돌린 요청은 빼고 담당자와 나눈 말은 사람과 함께 남긴다', async () => {
  const { lines } = await resume([
    ...turn('첫째', '1'),
    ...turn('둘째', '2'),
    ['staff.send', { text: '언제요?', person: 'desk', quote: '안녕하세요' }],
    ['staff.message', { text: '오전 10시요.', person: 'desk' }],
    ['session.undo', { requestId: '2' }],
  ]);
  expect(lines.map(({ text }) => text)).toEqual([
    '첫째',
    '첫째 답',
    '언제요?',
    '오전 10시요.',
  ]);
  expect(lines[2]).toMatchObject({ person: 'desk', quote: '안녕하세요' });
  expect(lines[2].at).toBe(Date.parse('2027-01-01T00:00:00.000Z'));
});

test('AI와의 대화가 길어도 담당자의 말은 버리지 않는다', async () => {
  const { lines } = await resume([
    ['staff.message', { text: '처음 답' }],
    ...Array.from({ length: 80 }, (_, i) => turn('요청' + i, String(i))).flat(),
  ]);
  expect(lines[0].text).toBe('처음 답');
  expect(lines).toHaveLength(101);
});

test('복기는 시간순으로 한 번씩만 보여주고 포크·복귀·되돌리기 시점의 답변을 사용한다', async () => {
  const service = fixture([
    ...turn('처음', '1', 'agent-a'),
    ...turn('본선', '2', 'agent-a'),
    ['session.create', { sessionId: 'b', title: '검증' }],
    ...turn('별도', '2', 'b'),
    ...turn('복귀', '3', 'agent-restarted'),
    ['session.create', { sessionId: 'c', fork: true, requestId: '1' }],
    ...turn('분기', '4', 'c'),
    ['session.undo', { requestId: '3' }],
    ...turn('다시', '5'),
    ['chat.send', { text: '대기', requestId: '6' }, 'b'],
    ['chat.send', { text: '동시', requestId: '7' }, 'b'],
    ['chat.answer', { text: '늦은 답', requestId: '6' }, 'b'],
  ]);
  const { lines } = await service.conversation({
    id: 'a',
    state: 'SUBMITTED',
    provider: 'pi',
  } as Attempt);
  const { turns } = pairTurns(lines);
  expect(turns.map((t) => t.sessionId)).toEqual([
    'main',
    'main',
    'b',
    'main',
    'c',
    'main',
    'b',
    'b',
  ]);
  expect(turns.map((t) => t.previousTurn)).toEqual([0, 1, 0, 2, 1, 2, 3, 3]);
  const rows = reviewHistory(turns);
  expect(rows[3].previousTurn).toBe(2);
  expect(rows[4].previousTurn).toBe(1);
  expect(rows[7].previousTurn).toBe(3);
  expect(rows[6].replyAfter).toBe(8);
});
