import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deadlineFor } from './workspace/deadline.mjs';
import { PiSessions } from './workspace/pi-sessions.mjs';

test('시작과 복원에는 서버가 지정한 실제 마감 시각이 필요하다', () => {
  const end = Date.UTC(2027, 0, 1, 13, 30);
  assert.equal(deadlineFor({ deadlineAt: '2027-01-01T22:30:00+09:00' }), end);
  for (const args of [{}, { deadlineAt: '잘못된 시각' }, { deadlineAt: null }]) {
    assert.throws(() => deadlineFor(args), { code: 'STATE' });
  }
});

test('여러 대화 중 승인 대기와 멈춘 요청은 빼고, 응답 완료 시각은 조회해도 변하지 않는다', (t) => {
  const now = Date.UTC(2027, 0, 1);
  t.mock.timers.enable({ apis: ['Date'], now });
  const sessions = new PiSessions(() => {}, () => {}, {}, { models: ['raon-1-mini'] });
  const main = sessions.main;
  main.active = { id: 'wait', started: now };
  main.decisions.set('pending', {});
  assert.equal(sessions.activity().aiBusy, false);
  const other = sessions.make('second');
  other.agents = new Map([['main', { id: other.main }]]);
  other.active = { id: 'reply', started: now, text: '', partial: '', index: 0 };
  assert.equal(sessions.activity().aiBusy, true);
  t.mock.timers.tick(15 * 60000);
  assert.equal(sessions.activity().aiBusy, false);
  other.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: '답' } });
  assert.equal(sessions.activity().aiBusy, true);
  other.receive({ type: 'agent_settled' });
  const completed = Date.now();
  t.mock.timers.tick(60000);
  assert.equal(sessions.activity().aiBusy, false);
  assert.equal(sessions.activity().aiCompletedAt, completed);
});
