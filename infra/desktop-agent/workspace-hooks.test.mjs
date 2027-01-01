import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hookCommand } from './workspace/hook-command.mjs';
import { hookRecord } from './workspace/hooks.mjs';
import { eventFor, responseFor, signalFor } from './workspace/hook-signal.mjs';
import { Journal } from './workspace/journal.mjs';
import { NativeCli, nativePrograms } from './workspace/native-cli.mjs';
import { Antigravity } from './workspace/antigravity.mjs';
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
  const hook = {hook_event_name:'UserPromptSubmit', model:'approved', prompt:'테스트 두 개 추가'};
  assert.deepEqual(responseFor(hook,'codex','approved'),{});
  assert.equal(responseFor(hook,'codex','unapproved').decision,'block');
  assert.equal(responseFor({...hook,model:undefined},'codex','approved').decision,'block');
});

for(const provider of ['codex','claude']){
  test(provider+' 가린 질문을 PTY에 한 번만 보내고, 직접 제출한 원문은 훅에서 차단한다',()=>{
    const program=nativePrograms[provider];
    const cli=new NativeCli(program);
    cli.select(program.model);
    const sent=[];
    const terminals={input:v=>sent.push(v)};
    const question='문의 '+marker+'@example.org\nMAX_CREDITS=18로 바꿔 줘';
    cli.prompt('one',question,terminals);
    cli.prompt('one',question,terminals);
    assert.deepEqual(sent,[{terminal:'agent',text:'\x1b[200~문의 [가림]\nMAX_CREDITS=18로 바꿔 줘\x1b[201~\r'}]);
    assert.deepEqual(cli.sync().messages,[]);
    const hook=prompt=>({hook_event_name:'UserPromptSubmit',model:program.model,prompt});
    const blocked=responseFor(hook(question),provider,program.model);
    assert.equal(blocked.decision,'block');
    if(provider==='claude') assert.equal(blocked.hookSpecificOutput.suppressOriginalPrompt,true);
    assert.ok(!JSON.stringify(blocked).includes(marker));
    assert.deepEqual(responseFor(hook('문의 [가림]\nMAX_CREDITS=18로 바꿔 줘'),provider,program.model),{});
    assert.deepEqual(signalFor(hook(question),provider),{event:'UserPromptSubmit',provider});
    for(const text of ['token='+marker,'abc\x1b[201~\rconfirm','cat .env']){
      assert.throws(()=>cli.prompt('two',text,terminals),{code:'SENSITIVE'});
    }
    assert.equal(sent.length,1);
  });
}
test('Antigravity ACP의 실제 전송 직전 본문과 기록에 정제된 질문만 남는다', async()=>{
  const frames=[];
  const agent=new Antigravity(e=>frames.push(e),e=>frames.push(e));
  agent.fixed='local';
  agent.open=async()=>{agent.session='test';};
  agent.rpc=async(method,data)=>{
    frames.push({method,data});
    return {stopReason:'end_turn'};
  };
  await agent.prompt('turn','MAX_CREDITS=18 검사, password='+marker);
  assert.equal(frames.find(f=>f.method==='session/prompt').data.prompt.at(-1).text,'MAX_CREDITS=18 검사, [가림]');
  assert.ok(!JSON.stringify([frames,agent.sync()]).includes(marker));
  await assert.rejects(agent.prompt('next','Authorization: Bearer '+marker),{code:'SENSITIVE'});
});

test('공식 CLI의 읽기 허용 목록 안에서 전송 전 감지가 실행된다',()=>{
  const base=fileURLToPath(new URL('./workspace/',import.meta.url));
  const argv=hookCommand.split(' ').slice(3).map(arg=>arg.replace('/opt/desktop/workspace/',base));
  assert.ok(argv.includes('--permission'));
  assert.ok(argv.filter(arg=>arg.startsWith('--allow-fs-read=')).every(arg=>arg.endsWith('.mjs')));
  const child=spawnSync(process.execPath,[...argv,'codex','test'],{
    input: JSON.stringify({hook_event_name:'UserPromptSubmit',model:'test',prompt:'검증 token='+marker}),
    encoding:'utf8',timeout:8000,
  });
  assert.equal(child.status,0,child.stderr);
  assert.equal(JSON.parse(child.stdout).decision,'block');
  assert.ok(!(child.stdout+child.stderr).includes(marker));
});

for(const provider of ['codex','claude','antigravity']) {
  test(provider+'는 동의한 응시에서만 훅 본문을 가려서 전달하고 임의 필드와 인증 파일은 버린다',async()=>{
    const native=provider!=='antigravity';
    const mk=(event,overrides={})=>native
      ? {hook_event_name:event, session_id:marker,tool_name:'Bash',tool_use_id:marker,
         tool_input:{command:'pytest -q', env:marker},tool_response:{stdout:'1 passed '+marker+'@example.org',headers:marker},
         prompt:'정원 검사 '+marker+'@example.org',last_assistant_message:'한 건 통과 '+marker+'@example.org',thinking:marker,...overrides}
      : {hookEventName:event,conversationId:marker,toolCall:{name:'run_command',id:marker,args:{CommandLine:'pytest -q',env:marker}},
         result:{output:'1 passed '+marker+'@example.org',reasoning:marker},...overrides};
    const journal=new Journal(()=>{});
    journal.provider=provider;
    journal.enhanced=true;
    journal.cliEvidenceProviders=[provider];
    journal.enqueue=async()=>{};
    const types=native?['UserPromptSubmit','PreToolUse','PostToolUse','Stop']:['PreToolUse','PostToolUse'];
    for(const type of types) {
      const hook=mk(type);
      const signal=signalFor(hook,provider,true);
      assert.ok(!JSON.stringify(signal).includes(marker));
      assert.equal(signalFor(hook,provider).text,undefined);
      assert.equal(eventFor(signal).content.text,undefined);
      const event=eventFor(signal,true);
      assert.ok(event.content.text);
      await journal.record(event);
    }
    const bodies=journal.buffer.map(e=>e.content.text);
    assert.ok(bodies.some(text=>text.includes('pytest -q')));
    assert.ok(bodies.some(text=>text.includes('1 passed [가림]')));
    if(native){
      assert.equal(bodies.at(0),'정원 검사 [가림]');
      assert.equal(bodies.at(-1),'한 건 통과 [가림]');
      assert.equal(eventFor(signalFor(mk(provider==='codex'?'Interrupt':'StopFailure'),provider,true),true).omittedReason,'interrupted');
    }
    journal.cliEvidenceProviders=[];
    await journal.record(eventFor(signalFor(mk('PostToolUse'),provider,true),true));
    assert.equal(journal.buffer.at(-1).content.text,undefined);
    assert.ok(!JSON.stringify(journal.buffer).includes(marker));
    const privateTool=native?{tool_input:{file_path:'.env'}}:{toolCall:{name:'read_file',id:marker,args:{AbsolutePath:'/workspace/.env'}}};
    const blocked=signalFor(mk('PostToolUse',privateTool),provider,true);
    assert.equal(blocked.text,undefined);
    assert.equal(blocked.omittedReason,'sensitive');
    assert.equal(eventFor({...blocked,text:'unexpected'},true).content.text,undefined);
  });
}
test('미지원 도구, 과대 출력, 추론 및 비공개 자식 메시지는 상세 수집에서 제외한다',()=>{
 const input={hook_event_name:'PostToolUse',tool_name:'Bash',tool_input:{command:'npm test'}};
 const probe=extra=>signalFor({...input,...extra},'codex',true);
 assert.equal(probe({tool_response:'a'.repeat(128001)}).omittedReason,'oversize');
 assert.equal(probe({tool_name:'unknown',tool_response:marker}).omittedReason,'unsupported');
 assert.equal(probe({tool_response:{content:[{type:'thinking',text:marker},{type:'text',text:'ok'}]}}).text,'ok');
 assert.equal(probe({tool_response:'<think>'+marker+'</think>'}).omittedReason,'sensitive');
 assert.equal(probe({tool_input:{command:'echo token='+marker},tool_response:'error '+marker}).text,undefined);
 assert.equal(probe({hook_event_name:'SubagentStop',last_assistant_message:marker}),null);
});
