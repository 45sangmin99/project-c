import { assert, test } from 'vitest';
import {
  workspaceEvent,
  workspaceInput,
  workspaceProvider,
  workspaceStart,
} from '@project-c/contracts';
import { checkResult } from './gateway-link.js';
import { safeFile } from './workspace-storage.js';

test('실행기에서 확인한 공급자와 시작, 재접속, 터미널 계약을 공유한다', () => {
  for (const provider of workspaceProvider.options) {
    const model = 'approved-model';
    assert.ok(
      workspaceInput.safeParse({ type: 'login.choose', data: { provider } })
        .success,
    );
    assert.ok(workspaceStart.safeParse({ provider, model }).success);
    assert.ok(
      checkResult.safeParse({
        provider,
        models: [model],
        loginReady: true,
        busy: false,
        bytes: 0,
        warnings: [],
        connected: true,
        collector: true,
      }).success,
    );
  }
  assert.ok(
    !workspaceStart.safeParse({ provider: 'choice', model: 'bad' }).success,
  );
  assert.ok(workspaceInput.safeParse({ type: 'agent.open' }).success);
  assert.ok(
    workspaceInput.safeParse({
      type: 'terminal.input',
      data: { terminal: 'agent', text: 'hi' },
    }).success,
  );
  assert.ok(
    !workspaceInput.safeParse({
      type: 'agent.open',
      data: { executable: '/bin/sh' },
    }).success,
  );
  assert.ok(
    !workspaceInput.safeParse({
      type: 'terminal.input',
      data: { terminal: 'other', text: 'hi' },
    }).success,
  );
});

test('훅에서 임의 텍스트나 로그인 기록을 허용하지 않는다', () => {
  const event = {
    source: 'hook',
    type: 'prompt.submit',
    actor: 'USER',
    content: {},
    sequence: 1,
    timestamp: new Date().toISOString(),
    parentSequence: null,
  };
  assert.ok(workspaceEvent.safeParse(event).success);
  for (const extra of [
    { actor: 'AI' },
    { content: { text: 'private' } },
    { type: 'login.input' },
    { type: 'terminal.output' },
    {
      type: 'tool.call',
      actor: 'AI',
      content: { tool: 'read_file', path: '.codex/auth.json' },
    },
  ])
    assert.ok(!workspaceEvent.safeParse({ ...event, ...extra }).success);
});

test('CLI 설정·인증 파일이 백업과 제출에 섞이지 않는다', () => {
  for (const path of [
    '.codex/config.toml',
    'src/.claude/settings.json',
    '.claude.json',
    'src/.credentials.json',
  ]) {
    assert.equal(safeFile({ path, size: 1, sha256: 'a'.repeat(64) }), false);
  }
});
