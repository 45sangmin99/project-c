import { afterEach, expect, test, vi } from 'vitest';
import { ChangeCollector } from './review-changes.js';
import type { Event } from './workspace-evidence.js';
import { judgeTurns } from './conversation-review.js';

afterEach(() => vi.unstubAllEnvs());
function event(fields: Partial<Event>): Event {
  return {
    sequence: 1,
    timestamp: new Date().toISOString(),
    source: 'file',
    type: 'file.modify',
    actor: 'AI',
    parentSequence: null,
    turnId: 'a',
    toolCallId: 'tool',
    content: {
      path: 'quota.ts',
      diff: { start: 0, removed: 'if (n > 4)', added: 'if (n >= 4)' },
    },
    ...fields,
  };
}
function setup() {
  const log = new ChangeCollector();
  for (const requestId of ['a', 'b'])
    log.record(
      event({
        type: 'chat.send',
        actor: 'USER',
        source: 'runner',
        content: { requestId },
      }),
    );
  return log;
}
test('동시에 진행한 요청의 파일 생성·수정·삭제를 각각 보내고 도구 실행 중 관찰을 구별한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const log = setup();
  log.record(
    event({
      type: 'file.create',
      sequence: 3,
      content: {
        path: 'test.ts',
        diff: { start: 0, added: 'assert(limit)', removed: '' },
      },
    }),
  );
  log.record(event({ turnId: 'b', sequence: 4, actor: 'UNKNOWN' }));
  log.record(
    event({
      type: 'file.delete',
      sequence: 5,
      content: {
        path: 'test.ts',
        diff: { start: 0, removed: 'assert(limit)', added: '' },
      },
    }),
  );
  log.record(event({ actor: 'USER', sequence: 6 }));
  log.record(event({ turnId: undefined, sequence: 7 }));
  const turns = ['a', 'b'].map((id) => ({
    prompt: '경계 확인 ' + id,
    reply: '확인 완료',
  }));
  await judgeTurns(
    turns,
    async (text) => {
      const { history } = JSON.parse(text);
      expect(history[0].changes.files.map((f: Event) => f.sequence)).toEqual([
        3, 5,
      ]);
      expect(history[0].changes.files[0].attribution).toBe('confirmed');
      expect(history[1].changes.files).toMatchObject([
        {
          sequence: 4,
          attribution: 'duringTool',
          diff: { added: 'if (n >= 4)', removed: 'if (n > 4)' },
        },
      ]);
      return {
        summary: '확인',
        notes: [1, 2].map((turn) => ({
          turn,
          effect: 'progressed',
          title: '경계',
          review: '실행',
          retry: '',
        })),
      };
    },
    ['a', 'b'].map((id) => log.forRequest(id)),
  );
});

test('민감·이진·과대·미연결 변경과 중복 요청을 확정 근거로 쓰지 않는다', () => {
  const log = setup();
  const contents: Event['content'][] = [
    { path: '.env', diff: { start: 0, removed: '', added: 'a' } },
    { path: 'a', binary: true },
    { path: 'a', diff: { offset: 0, added: 'x'.repeat(65000), removed: '' } },
    { path: 'a', diff: { start: 1, removed: '', added: 'a@example.org' } },
  ];
  for (const content of contents) log.record(event({ content }));
  log.record(event({ toolCallId: undefined }));
  expect(log.forRequest('a')).toEqual({ omitted: 5, files: [] });
  log.record(event({ type: 'chat.send', content: { requestId: 'a' } }));
  expect(log.forRequest('a')).toBeUndefined();
});
const discovery = {
  turn: 1,
  effect: 'exposed',
  title: '원인 확인',
  review: '합계가 달라 중복 집계를 확인했습니다.',
  decision: '정산표 금액',
  check: '영수증 합계가 달라요',
  outcome: '중복 집계 확인',
  checkTurn: 1,
  outcomeTurn: 2,
  retry: '',
};
const sample = [
  { prompt: '정산표 금액과 영수증 합계가 달라요', reply: '내역을 비교할까요?' },
  { prompt: '진행해 주세요', reply: '중복 집계 확인' },
];
const ask = async () => ({
  summary: '합계 검증',
  notes: [
    discovery,
    {
      turn: 2,
      effect: 'approved',
      title: '승인',
      review: '확인을 승인했어요',
      retry: '',
    },
  ],
});
test('후속 검증으로 드러난 결함은 결정한 요청에만 귀속한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  expect((await judgeTurns(sample, ask)).notes.map((x) => x.mark)).toEqual([
    '!!',
    '✓',
  ]);
});
test('다른 세션·되돌리기·늦게 도착한 응답·실제 인용 누락은 연결하지 않는다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  for (const turns of [
    [sample[0], { ...sample[1], sessionId: 'other', previousTurn: 1 }],
    [sample[0], { ...sample[1], previousTurn: 0 }],
    [{ ...sample[0], replyAfter: 2 }, sample[1]],
    [sample[0], { ...sample[1], reply: '예상과 동일' }],
  ]) {
    expect((await judgeTurns(turns, ask)).notes[0].mark).toBe('!');
  }
});
