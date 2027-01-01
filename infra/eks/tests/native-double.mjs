#!/usr/bin/env node
// 네트워크가 없는 테스트 이미지에서만 동작한다. CLI별 실제 관리 설정의 명령을 호출한다.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { basename } from 'node:path';
import { createInterface } from 'node:readline';
import { nativePrograms } from '/opt/desktop/workspace/native-cli.mjs';

const provider = basename(process.argv[1]);
const program = nativePrograms[provider];
const args = process.argv.slice(2);
const status = '/home/agent/.test-' + provider;
const same = expected => JSON.stringify(expected) === JSON.stringify(args);
assert.equal(process.env.HOME, '/home/agent');
assert.equal(process.getuid(), 11000);
assert.equal(process.env.COLLECTOR_TOKEN, undefined);
if (same(program.status)) {
  process.stdout.write('status-only-canary');
  process.exit(existsSync(status) ? 0 : 1);
}
if (same(program.logout)) {
  rmSync(status, {force:true});
  process.exit(0);
}
if (same(program.login) || (provider === 'claude' && same([...program.login,'--console']))) {
  assert.equal(process.cwd(), '/home/agent');
  process.stdout.write('TEST LOGIN');
  process.stdin.once('data', data => {
    if (!data.toString().includes('login-canary')) process.exit(1);
    writeFileSync(status, 'private-auth-canary', {mode:0o600});
    process.exit(0);
  });
} else {
  assert.deepEqual(args, [...program.args, '--model', program.model]);
  assert.equal(process.cwd(), '/workspace');
  assert.ok(existsSync(status));
  const { hooks } = JSON.parse(readFileSync(program.settings, 'utf8'));
  function run(event, extra = {}) {
    const input = {
      session_id: 'session-canary', model: program.model,
      hook_event_name: event, tool_name: provider === 'codex' ? 'apply_patch' : 'Edit',
      tool_use_id: 'id-canary', tool_input: {path:'native.txt',content:'written by '+provider,env:'private-input-canary'},
      ...extra,
    };
    const command = hooks[event][0].hooks[0].command;
    return JSON.parse(execFileSync('/bin/sh', ['-c', command], {input:JSON.stringify(input)}));
  }
  process.stdout.write('TEST CLI ' + provider);
  for await (const prompt of createInterface({ input:process.stdin })) {
    const text=prompt.replace(/^\x1b\[200~/,'').replace(/\x1b\[201~$/,'');
    assert.equal(text,'read starter.txt [가림] MAX_CREDITS=18');
    assert.equal(run('UserPromptSubmit', {prompt:'private-canary@example.org test'}).decision,'block');
    assert.deepEqual(run('UserPromptSubmit', {prompt:text}), {});
    process.stdout.write('TEST BUSY');
    await new Promise(resolve => setTimeout(resolve, 1800));
    const denial = run('PreToolUse', {tool_input:{path:'/home/agent/.codex/auth.json'}});
    assert.equal(denial.hookSpecificOutput.permissionDecision, 'deny');
    assert.deepEqual(run('PreToolUse'), {});
    writeFileSync('native.txt', 'written by ' + provider);
    assert.deepEqual(run('PostToolUse', {tool_response:{output:'updated native.txt canary@example.org',token:'result-canary'}}), {});
    assert.deepEqual(run('Stop', {last_assistant_message:'file updated canary@example.org',thinking:'private-reply-canary'}), {});
    process.stdout.write('TEST RESPONSE private-reply-canary\n');
  }
}
