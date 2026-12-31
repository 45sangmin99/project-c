import { assert, test } from 'vitest';
import {
  workspaceBatch,
  workspaceConsentVersion,
  workspaceEvent,
  workspaceInput,
  workspaceProvider,
  workspaceStart,
} from '@project-c/contracts';
import { checkResult } from './gateway-link.js';
import {
  cliEvidenceProviders,
  projectBatch,
  capabilities,
} from './workspace-evidence.js';
import type { Attempt } from './workspace-policy.js';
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

test('v3 고지와 실제 공급사가 일치해야 훅의 허용된 본문을 보관한다', () => {
  for (const provider of ['codex', 'claude', 'antigravity']) {
    const a = {
      provider,
      consentVersion: workspaceConsentVersion,
      generation: 2,
    } as Attempt;
    assert.deepEqual(cliEvidenceProviders(a), [provider]);
    const native = provider !== 'antigravity';
    const items = native
      ? ['prompt.submit', 'tool.call', 'tool.result', 'agent.stop']
      : ['tool.call', 'tool.result'];
    const batch = workspaceBatch.parse({
      attemptId: crypto.randomUUID(),
      batchNumber: 1,
      events: items.map((type, i) => ({
        type,
        provider,
        source: 'hook',
        schemaVersion: 2,
        actor: type === 'prompt.submit' ? 'USER' : 'AI',
        sequence: i + 1,
        timestamp: new Date().toISOString(),
        parentSequence: i || null,
        content: {
          text: '실제 내용 email@example.org',
          ...(type.startsWith('tool.') ? { tool: 'run_command' } : {}),
          ...(type === 'tool.result' ? { outcome: 'success' } : {}),
        },
      })),
    });
    const accepted = projectBatch(a, batch);
    assert.ok(
      accepted.events.every((e) => e.content.text === '실제 내용 [가림]'),
    );
    assert.ok(capabilities(a).observed.includes('toolOutput'));
    for (const consentVersion of ['attempt-evidence-v2', 'old']) {
      const old = projectBatch({ ...a, consentVersion }, batch);
      assert.ok(old.events.every((e) => e.content.text === undefined));
      assert.equal(
        old.events[0].schemaVersion,
        consentVersion === 'attempt-evidence-v2' ? 2 : undefined,
      );
    }
    const wrong = projectBatch(
      { ...a, provider: provider === 'codex' ? 'claude' : 'codex' },
      batch,
    );
    assert.ok(wrong.events.every((e) => e.content.text === undefined));
    const forged = projectBatch({ ...a, provider: 'raon' }, batch);
    assert.ok(forged.events.every((e) => e.type === 'observation.omitted'));
    assert.ok(
      !workspaceEvent.safeParse({
        ...batch.events[0],
        content: { ...batch.events[0].content, secret: 'not permitted' },
      }).success,
    );
  }
});
