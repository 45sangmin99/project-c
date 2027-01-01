import { expect, test, vi } from 'vitest';
import { WorkspaceEvents } from './workspace-events.js';
import type { Attempt } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';

type Content = Record<string, unknown>;

/** 기록 한 묶음을 읽어 새 컨테이너에 돌려줄 대화를 만든다. */
function resume(
  events: readonly (readonly [
    type: string,
    content: Content,
    agent?: string,
  ])[],
) {
  const query = {
    from: () => query,
    where: () => query,
    orderBy: () => query,
    limit: () => Promise.resolve([{ key: 'batch' }]),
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
  return service.resumable({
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
