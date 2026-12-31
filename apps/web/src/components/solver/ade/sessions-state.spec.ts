import { describe, expect, it } from 'vitest';
import {
  emptySessions,
  lastUsed,
  receiveSessions,
  type SessionsState,
  statusOf,
} from './sessions-state';

const other = '7f5a0f0e-2a5a-4b61-9d0e-2f1f0f4d9a11';
const run = (
  packets: readonly unknown[],
  from: SessionsState = emptySessions,
) =>
  packets.reduce<SessionsState>(
    (state, packet, index) => receiveSessions(state, packet, index * 1000),
    from,
  );
const dialogue = {
  messages: [],
  active: null,
  partial: '',
  permissions: [],
  progress: [],
  interrupted: false,
};
const step = (callId: string, status: string, extra = {}) => ({
  type: 'tool.progress',
  callId,
  summary: 'read a.ts',
  status,
  ...extra,
});
const accept = (requestId: string, text = '요청') => ({
  type: 'chat.accepted',
  requestId,
  text,
});

describe('세션 상태', () => {
  it('요청마다 단계와 고친 파일을 모은다', () => {
    const { sessions } = run([
      accept('r1'),
      step('t1', 'in_progress'),
      step('t1', 'completed', { tool: 'edit', target: 'b.ts', added: 2 }),
      step('t2', 'failed'),
      { type: 'chat.delta', requestId: 'r1', text: '답' },
      {
        type: 'chat.done',
        requestId: 'r1',
        reason: 'end_turn',
        files: [{ path: 'b.ts', added: 2, removed: 0 }],
      },
      accept('r2'),
    ]);
    expect(sessions[0].active).toBe('r2');
    expect(sessions[0].messages.map((line) => line.text)).toEqual([
      '요청',
      '답',
      '요청',
    ]);
    expect(sessions[0].works.r1).toMatchObject({
      startedAt: 0,
      endedAt: 5000,
      outcome: 'end_turn',
      files: [{ path: 'b.ts' }],
      steps: [
        { status: 'done', tool: 'edit', target: 'b.ts', added: 2 },
        { status: 'failed', tool: 'read', target: 'a.ts' },
      ],
    });
  });

  it('일하는 도중에 전한 말은 앞 요청의 작업을 끊지 않는다', () => {
    const { sessions } = run([
      accept('r1'),
      accept('r2'),
      step('t', 'in_progress'),
    ]);
    expect(sessions[0].active).toBe('r1');
    expect(sessions[0].works.r1.steps).toHaveLength(1);
    expect(sessions[0].messages).toHaveLength(2);
  });

  it('다른 세션의 소식은 그 세션에만 넣는다', () => {
    const list = {
      type: 'session.list',
      sessions: [
        { id: 'main', title: null, createdAt: 1, removed: false },
        { id: other, title: '둘째', createdAt: 2, removed: false },
      ],
    };
    const state = run([
      list,
      { type: 'session.event', session: other, event: accept('r1') },
      {
        type: 'session.event',
        session: other,
        event: { type: 'tool.request', callId: 'c', summary: 'bash npm test' },
      },
    ]);
    expect(state.sessions.map(statusOf)).toEqual(['idle', 'waiting']);
    expect(lastUsed(state.sessions[1])).toBe(1000);
    // 지운 세션은 목록에서 빠지고 나머지의 대화는 남는다.
    const left = run(
      [
        {
          ...list,
          sessions: [{ ...list.sessions[0], removed: true }, list.sessions[1]],
        },
      ],
      state,
    );
    expect(left.sessions).toHaveLength(1);
    expect(left.sessions[0].messages).toHaveLength(1);
  });

  it('다시 연결하면 서버가 보관한 모든 요청으로 맞춘다', () => {
    const state = run([
      {
        type: 'session.state',
        ...dialogue,
        history: [{ role: 'user', text: '복구 전' }],
        features: ['sessions'],
        sessions: [
          {
            id: 'main',
            title: '이름',
            createdAt: 5,
            removed: false,
            ...dialogue,
            history: [],
            approval: 'auto',
            levels: ['low', 'high'],
            thinking: 'high',
            queue: [{ requestId: 'q', text: '다음', images: 1 }],
            turns: [
              { requestId: 'r1', steps: [step('t', 'completed')], files: [] },
              { requestId: 'r2', steps: [], files: [], outcome: 'cancelled' },
            ],
          },
        ],
      },
    ]);
    expect(state.features).toEqual(['sessions']);
    expect(state.sessions[0]).toMatchObject({
      title: '이름',
      approval: 'auto',
      thinking: 'high',
      history: [{ text: '복구 전' }],
      queue: [{ text: '다음' }],
      works: {
        r1: { steps: [{ status: 'done' }] },
        r2: { outcome: 'cancelled' },
      },
    });
  });

  it('예전 실행 이미지에서는 마지막 요청의 단계만 맞추고 기능은 없는 것으로 본다', () => {
    const before = run([accept('r1'), step('t1', 'in_progress')]);
    const state = run(
      [
        {
          type: 'session.state',
          ...dialogue,
          messages: [{ role: 'user', text: '요청', requestId: 'r1' }],
          progress: [
            { callId: 't1', summary: 'read a.ts', status: 'completed' },
          ],
        },
        { type: 'something.new' },
        '글',
      ],
      before,
    );
    expect(state.features).toEqual([]);
    expect(state.sessions[0].works.r1.steps).toMatchObject([
      { id: 't1', status: 'done' },
    ]);
  });
});
