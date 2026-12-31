import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hookRecord } from './workspace/hooks.mjs';
import { eventFor, responseFor, signalFor } from './workspace/hook-signal.mjs';
import { Journal } from './workspace/journal.mjs';
import { clean, sensitive, excluded } from './workspace/privacy.mjs';

const marker = 'this-must-never-be-recorded';
const fake = {
  hookEventName: 'PreToolUse',
  toolCall: { id: marker, name: 'run_command', args: { CommandLine: marker } },
  conversationId: marker,
  rootConversationId: marker,
  modelName: marker,
  transcriptPath: marker,
  result: { output: marker },
};

test('Hook records only bounded metadata and pairs calls without raw payloads', async () => {
  const j = new Journal(() => {});
  j.enqueue = async () => {}; // Verify the in-memory event just before disk persistence.
  for (const h of [fake, { ...fake, hookEventName: 'PostToolUse', error: marker }, { ...fake, hookEventName: 'Stop' }]) {
    assert.equal(JSON.stringify(signalFor(h)).includes(marker), false);
    await j.record(hookRecord(h));
  }
  assert.deepEqual(j.buffer.map(e => [e.type, e.content, e.parentSequence]), [
    ['tool.call', {tool: 'run_command'}, null],
    ['tool.result', {tool: 'run_command', outcome: 'error'}, 1],
    ['agent.stop', {}, null],
  ]);
  assert.ok(j.buffer.every(e => e.source === 'hook' && e.actor === 'AI'));
  assert.equal(j.links.size, 0);
  assert.equal(JSON.stringify(j.buffer).includes(marker), false);
  assert.equal(hookRecord({...fake,hookEventName:'PostToolUse'}).content.outcome,'success');
});

test('Unrecognized input cannot smuggle names, nested objects or IDs through the socket', () => {
  assert.equal(signalFor({...fake,hookEventName:'SessionStart'}), null);
  assert.equal(signalFor({...fake,toolCall:{name:marker}}).tool, 'other');
  assert.equal(eventFor({...signalFor(fake), tool:marker}), null);
  assert.equal(eventFor({...signalFor(fake), key:marker}), null);
  assert.equal(eventFor({...signalFor(fake),failed:{}}), null);
  assert.ok(!JSON.stringify(eventFor({...signalFor(fake),extra:marker})).includes(marker));
});

test('Commands targeting credential stores are denied and ordinary commands remain interactive', () => {
  for(const path of ['/home/agent/.gemini', '~/.ssh/id_ed25519', '/proc/self/environ', '/run/sphinx-agent/events.sock', '.env.local', 'auth.json', 'agy login']) {
    assert.equal(responseFor({...fake, toolCall: {args: {CommandLine:'cat ' + path}}}).decision, 'deny');
  }
  assert.deepEqual(responseFor({...fake, toolCall: {args:{CommandLine:'npm test'}}}), {});
});

test('Authentication artifacts are excluded from file paths and recorded text', () => {
  for (const name of ['.gemini', '.agents', 'oauth_creds.json', 'application_default_credentials.json', '.env', '.git-credentials']) assert.ok(excluded(name));
  for (const text of ['4/0' + marker, 'ya29.' + marker, '1//' + marker, 'https://accounts.google.com/o/oauth2/auth?code=' + marker, 'Authorization: Bearer ' + marker, 'Cookie: auth=' + marker, 'X-API-Key: ' + marker]) {
    assert.ok(sensitive(text));
    assert.equal(clean(text), '[민감정보 제외]');
  }
  assert.deepEqual(clean({a: {access_token:marker, refresh_token:marker, authorization:marker, transcriptPath:marker, count:1}}),{a:{count:1}});
  assert.equal(sensitive('학생 100명 중 정확히 한 명만 등록한다.'),false);
});

for (const provider of ['codex', 'claude']) {
  test(provider + ' uses only normalized hook metadata and links the result to the tool call', () => {
    const hook = {
      session_id: marker, tool_name: 'Bash', tool_use_id: marker, model: 'approved',
      tool_input: { command: marker }, tool_response: { output: marker },
      prompt: marker, last_assistant_message: marker, transcript_path: marker,
    };
    const toEvent = name => {
      const signal = signalFor({ ...hook, hook_event_name: name }, provider);
      assert.ok(!JSON.stringify(signal).includes(marker));
      assert.equal(signal.provider, provider);
      return eventFor(signal);
    };
    const call = toEvent('PreToolUse');
    const result = toEvent('PostToolUse');
    assert.equal(call.content.tool, 'run_command');
    assert.ok(call.link);
    assert.equal(result.parent, call.link);
    assert.deepEqual(result.content, {tool:'run_command',outcome:'success'});
    if (provider === 'claude') assert.equal(toEvent('PostToolUseFailure').content.outcome, 'error');
    assert.deepEqual(toEvent('UserPromptSubmit'), {type:'prompt.submit', actor:'USER', source:'hook', content:{}});
    assert.deepEqual(toEvent('Stop').content, {});
    assert.equal(signalFor({...hook,hook_event_name:'SessionStart'}, provider), null);
    assert.equal(eventFor({event:'Stop',provider:'other'}),null);
    assert.equal(eventFor({event:'UserPromptSubmit',provider:'antigravity'}),null);
    assert.deepEqual(clean({transcript_path:marker}),{});
    assert.equal(signalFor({...hook,hook_event_name:'PreToolUse',tool_name:marker},provider).tool,'other');
  });

  test(provider + ' protects the credential stores and accepts ordinary tool calls', () => {
    for(const path of ['.codex', '.claude', '.claude.json', '.credentials.json']) {
      assert.ok(excluded(path));
      assert.ok(sensitive('cat ~/' + path));
      const blocked = responseFor({hook_event_name:'PreToolUse',tool_input:{file_path:'~/' + path}},provider);
      assert.equal(blocked.hookSpecificOutput.permissionDecision,'deny');
    }
    assert.deepEqual(responseFor({hook_event_name:'PreToolUse',tool_input:{command:'npm test'}},provider),{});
    assert.ok(sensitive('codex login --device-auth'));
    assert.ok(sensitive('claude auth status'));
    assert.ok(sensitive('https://auth.openai.com/codex/device'));
    assert.ok(sensitive('https://claude.ai/oauth/authorize'));
  });
}

test('Codex blocks prompts after switching away from the selected model', () => {
  const hook = {hook_event_name:'UserPromptSubmit', model:'approved'};
  assert.deepEqual(responseFor(hook,'codex','approved'),{});
  assert.equal(responseFor(hook,'codex','unapproved').decision,'block');
  assert.equal(responseFor({...hook,model:undefined},'codex','approved').decision,'block');
});
