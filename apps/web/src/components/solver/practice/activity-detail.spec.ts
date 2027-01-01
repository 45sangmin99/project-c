import { assert, test } from 'vitest';
import {
  type ActivityEvent,
  changesOf,
  detailsOf,
  isMerged,
  linkActivity,
  sequenceOf,
  titleOf,
} from './activity-detail';

let sequence = 0;
function event(
  type: string,
  content: ActivityEvent['content'],
  extra: Partial<ActivityEvent> = {},
): ActivityEvent {
  return {
    sequence: ++sequence,
    timestamp: '2027-01-01T00:00:00.000Z',
    type,
    source: 'runner',
    actor: 'AI',
    parentSequence: null,
    content,
    ...extra,
  };
}

test('모델 호출은 답을 받은 뒤에만 한 줄로 합치고 두 순번을 모두 보여 준다', () => {
  const asked = event('model.request', { callId: 'a', model: 'm' });
  const lost = event('model.request', { callId: 'b', model: 'm' });
  const answer = event('model.response', { callId: 'a', model: 'm' });
  const links = linkActivity([asked, lost, answer]);
  assert.isTrue(isMerged(asked, links));
  assert.isFalse(isMerged(lost, links));
  assert.isFalse(isMerged(answer, links));
  assert.equal(
    sequenceOf(answer, links),
    `#${asked.sequence}, #${answer.sequence}`,
  );
  assert.equal(titleOf(lost), '모델 호출 · 답을 확인하지 못함');
});

test('모델 이름, 재시도, 오류를 짧은 말로 보여 준다', () => {
  assert.deepEqual(
    detailsOf(
      event('model.response', {
        model: 'fast',
        responseModel: 'fast-2026',
        attempt: 2,
        status: 503,
        reason: 'error',
      }),
    ),
    ['fast 요청, fast-2026 응답', '2번째 시도', '오류 503', '실패'],
  );
  assert.deepEqual(
    detailsOf(
      event('model.response', { model: 'm', responseModel: 'm', attempt: 1 }),
    ),
    ['m'],
  );
  assert.deepEqual(
    detailsOf(
      event('model.retry', {
        outcome: 'scheduled',
        attempt: 1,
        maxAttempts: 3,
        delayMs: 2000,
        status: 503,
      }),
    ),
    ['1번째 재시도 (최대 3번)', '2초 기다림', '오류 503'],
  );
});

test('명령과 수정 요청을 구분하고 거절한 까닭을 남긴다', () => {
  const command = event('tool.call', {
    tool: 'run_command',
    command: 'npm test',
  });
  const edit = event('tool.call', {
    tool: 'edit_file',
    path: 'a.js',
    changes: [{ removed: 'a', added: 'b' }, { removed: 1 }, null],
  });
  assert.equal(titleOf(command), '명령 실행 요청');
  assert.equal(titleOf(edit), '파일 수정 요청');
  assert.deepEqual(changesOf(edit), [{ removed: 'a', added: 'b' }]);
  assert.deepEqual(
    detailsOf(event('tool.result', { outcome: 'error', blocked: 'denied' })),
    ['거절해서 실행하지 않음'],
  );
});

test('하위 에이전트는 시작한 순서로 번호를 붙이고 다른 AI의 기록은 그대로 둔다', () => {
  const links = linkActivity([
    event('agent.start', {}, { agentId: 'x' }),
    event('tool.call', {}, { agentId: 'x' }),
    event('agent.start', {}, { agentId: 'y' }),
  ]);
  assert.deepEqual(
    [...links.agents],
    [
      ['x', 1],
      ['y', 2],
    ],
  );
  const hook = event('tool.call', { tool: 'run_command', text: 'npm test' });
  assert.isNull(titleOf(hook));
  assert.deepEqual(detailsOf(hook), []);
  assert.deepEqual(changesOf(hook), []);
});

test('세션과 Git 기록은 브랜치, 파일, 충돌을 보여 준다', () => {
  assert.deepEqual(
    detailsOf(
      event('git.merge', { branch: 'fix/returned', files: 2, conflicts: 1 }),
    ),
    ['fix/returned', '파일 2개', '충돌 1곳을 풂'],
  );
  assert.equal(
    titleOf(event('session.create', { sessionId: 's', fork: true })),
    '대화를 나눠 새 세션 시작',
  );
  assert.isNull(titleOf(event('session.create', { sessionId: 's' })));
});
