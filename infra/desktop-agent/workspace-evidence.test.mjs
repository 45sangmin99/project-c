import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {redactText,filterEvidence,protectedPath,sensitive,unsafeInput} from './workspace/evidence.mjs';
import {Journal} from './workspace/journal.mjs';
import {eventFor,signalFor} from './workspace/hook-signal.mjs';
import {Runs,summarize} from './workspace/test-evidence.mjs';
import {Snapshots} from './workspace/snapshots.mjs';
import {Raon} from './workspace/raon.mjs';

const canary='NEVER_RECORD_THIS';
const sha=text=>createHash('sha256').update(text).digest('hex');
function memory(provider='raon'){
  const j=new Journal(()=>{});
  j.enhanced=true;
  j.provider=provider;
  j.generation=1;
  j.enqueue=async()=>{};
  return j;
}
test('고지 이전의 응시에는 새 편집·붙여넣기·테스트 정보와 식별자를 남기지 않는다',async()=>{
  const journal=memory();
  journal.enhanced=false;
  await journal.record({type:'web.action',source:'web',actor:'USER',content:{action:'paste',characters:9}});
  await journal.record({type:'test.result',source:'terminal',actor:'USER',content:{passed:4}});
  await journal.record({type:'web.action',source:'web',actor:'USER',saveId:randomUUID(),content:{action:'tab.hidden'}});
  assert.equal(journal.buffer.length,1);
  assert.deepEqual(journal.buffer[0].content,{action:'tab.hidden'});
  assert.equal(journal.buffer[0].saveId,undefined);
});
test('이메일·전화·이름·주민번호·계정 경로·서명·양쪽 Diff와 중첩 키를 검사한다',()=>{
  for(const value of ['02-345-6789','+82 10 1234 5678','someone@example.org','990101-1234567',
    '이름: 김가람','저는 김가람입니다','김가람 님','fullName: Alice Example','C:\\Users\\student\\notes',
    'https://example.com/?X-Amz-Signature='+canary,'4/0'+canary,'echo $MY_SECRET','export ACCESS_ID='+canary,
    'env','cat .env.local','apiKey = '+canary,'토큰은 '+canary,'-----BEGIN OPENSSH PRIVATE KEY-----']){
    assert.ok(sensitive(value),value);
    for(const key of ['added','removed']){
      const result=filterEvidence({type:'file.modify',source:'file',content:{path:'service.py',diff:{start:0,added:'',removed:'',[key]:value}}},'raon',true);
      assert.equal(result.omittedReason,'sensitive');
      assert.equal(result.content.diff,undefined);
    }
  }
  for(const path of ['.env.local','auth.json','server.p12','.aws/config','.codex/auth.json','x/.ssh/id_rsa','../out','/proc/self/environ'])assert.ok(protectedPath(path));
  assert.ok(!sensitive('export function add(a,b) { return a+b; }'));
  assert.ok(!protectedPath('src/service.py'));
  for(const key of ['accessToken','authorization','token','cookie','thinking','chain_of_thought','env'])assert.ok(unsafeInput({payload:[{[key]:canary}]}));
});
for(const provider of ['raon','antigravity','codex','claude']){
  test(provider+' 본문·오류·미지원 필드 제한 및 가명 연결',async()=>{
    const j=memory(provider);
    const native=['claude','codex'].includes(provider);
    const source=provider==='antigravity'?'acp':'runner';
    const requestId=randomUUID();
    const content={requestId,text:native?canary:'공개 질문',usage:{inputTokens:12,raw:canary},reasoning:canary,headers:{Authorization:canary}};
    await j.record({source,type:'chat.send',actor:'USER',link:'prompt/'+requestId,content});
    await j.record({source,type:'chat.answer',actor:'AI',parent:'prompt/'+requestId,content:{...content,text:'토큰: '+canary}});
    await j.record({source,type:'unreviewed.'+canary,actor:'AI',content:{raw:canary}});
    if(native) assert.equal(j.buffer[0].omittedReason,'restricted');
    else {
      assert.equal(j.buffer[0].content.text,'공개 질문');
      assert.equal(j.buffer[1].parentSequence,1);
      assert.equal(j.buffer[1].omittedReason,'sensitive');
      assert.deepEqual(j.buffer[1].content.usage,{inputTokens:12});
    }
    if(provider!=='raon'){
      const hook={session_id:canary,tool_use_id:canary,tool_name:'Bash',tool_input:{secret:canary},conversationId:canary,
        toolCall:{name:'run_command',id:canary},error:'Error: '+canary};
      for(const key of ['PreToolUse','PostToolUse']) await j.record(eventFor(signalFor({...hook,hook_event_name:key,hookEventName:key},provider)));
      const call=j.buffer.at(-2),result=j.buffer.at(-1);
      assert.ok(call.toolCallId);
      assert.equal(call.toolCallId,result.toolCallId);
      assert.equal(result.parentSequence,call.sequence);
      assert.equal(result.content.outcome,'error');
    }
    assert.ok(!JSON.stringify(j.buffer).includes(canary));
  });
}
test('중단 후 재개한 전송은 같은 묶음으로 재시도하고 디스크에 원문을 남기지 않는다',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sphinx-evidence-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const meta={provider:'raon',generation:2,evidenceEnabled:true,sequence:0,batchNumber:0};
  const batches=[];
  const send=async(_,batch)=>{
    batches.push(batch);
    if(batches.length===1)throw Error('offline');
    return {batchNumber:batch.batchNumber,acceptedThrough:batch.events.at(-1).sequence,missing:[]};
  };
  const j=new Journal(send,dir);
  await j.open(meta);
  await j.record({source:'web',actor:'USER',type:'web.action',content:{action:'paste',characters:22,clipboard:canary,secret:canary}});
  await j.record({source:'runner',actor:'USER',type:'chat.send',content:{text:'Cookie: '+canary}});
  await assert.rejects(j.flush(),/offline/);
  for(const name of await readdir(dir))assert.ok(!(await readFile(join(dir,name),'utf8')).includes(canary));
  const resumed=new Journal(send,dir);
  await resumed.open({...meta,sequence:2,batchNumber:1});
  await resumed.retryMissing([[1,2]]);
  assert.deepEqual(batches[0],batches[1]);
  assert.deepEqual(batches[1].events[0].content,{action:'paste',characters:22});
  assert.equal(resumed.sequence,2);
  assert.equal((await readdir(dir)).includes('1.json'),false);
});
test('18학점 요청 → AI 수정 → 21학점 실패 → 직접 저장 → 같은 테스트 재실행',async()=>{
  const j=memory();
  const record=e=>j.record(e);
  const files=new Map([['service.py','pass']]);
  let input;
  let direct;
  const agent=new Raon(()=>{},record,req=>{input=req;},{
    running:()=>true,list:async()=>[{path:'service.py',size:4}],read:async p=>files.get(p),
    edit:async (p,text,beforeSha256)=>{assert.equal(beforeSha256,sha(files.get(p)));files.set(p,text);return {beforeSha256,afterSha256:sha(text)};},
    direct:notice=>{direct=notice;},
  });
  agent.select('raon-1-mini');
  const requestId=randomUUID();
  agent.prompt(requestId,'18학점 초과 신청을 막아 줘');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(input.id,requestId);
  await agent.receive({id:requestId,result:{edits:[{name:'service.py',text:'credit < 22'}],reply:'적용했습니다.',usage:{inputTokens:19}}});
  const tracker=new Snapshots(null,j,1000,()=>{});
  async function observe(notice,prev,next){
    tracker.direct.set('service.py',notice);
    await tracker.record('service.py',{sha256:prev,binary:true,size:4},{sha256:next,binary:true,size:10});
  }
  await observe(direct,sha('pass'),sha('credit < 22'));
  const runs=new Runs();
  const run=(output,exitCode)=>{
    const r=runs.start('pytest test_service.py::test_21');
    record({source:'terminal',type:'terminal.command',actor:'USER',runId:r.runId,link:r.key,content:{text:r.text}});
    r.output=output;
    runs.finish(r,exitCode,record);
  };
  run('FAILED test_service.py::test_21 - AssertionError: 21 credits accepted\n1 failed in 0.1s',1);
  const saveId=randomUUID();
  const parent='save/'+saveId;
  await record({source:'web',type:'web.file.write',actor:'USER',link:parent,saveId,content:{path:'service.py'}});
  const manual={actor:'USER',parent,saveId,beforeSha256:sha('credit < 22'),afterSha256:sha('credit <= 18')};
  await observe(manual,manual.beforeSha256,manual.afterSha256);
  run('1 passed in 0.1s',0);
  await observe(manual,sha('parallel change'),manual.afterSha256);
  const [ai,user,unknown]=j.buffer.filter(e=>e.type==='file.modify');
  const [failed,passed]=j.buffer.filter(e=>e.type==='test.result');
  assert.equal(ai.actor,'AI');
  assert.equal(ai.toolCallId,j.buffer.find(e=>e.type==='tool.call').toolCallId);
  assert.equal(j.buffer[ai.parentSequence-1].type,'file.write');
  assert.equal(j.buffer[0].turnId,ai.turnId);
  assert.equal(user.actor,'USER');
  assert.equal(user.saveId,saveId);
  assert.equal(unknown.actor,'UNKNOWN');
  assert.equal(unknown.saveId,undefined);
  assert.equal(unknown.parentSequence,null);
  assert.equal(failed.content.failed,1);
  assert.equal(failed.content.test,'test_service.py::test_21');
  assert.equal(failed.content.failure,'assertion');
  assert.equal(passed.content.passed,1);
  assert.equal(passed.content.rerunOf,failed.runId);
  assert.ok(failed.sequence<user.sequence && user.sequence<passed.sequence);
});
test('일반 출력과 종료 코드는 테스트 성공 근거가 아니다',()=>{
  assert.equal(summarize('echo hi',canary),null);
  assert.equal(summarize('pytest','finished').omittedReason,'missing');
  assert.equal(summarize('npm test','Tests: 1 failed, 3 passed, 4 total\nTest Suites: 1 failed').content.passed,3);
  assert.equal(summarize('node --test','# tests 5\n# pass 3\n# fail 2').content.failed,2);
  assert.equal(summarize('pytest','AssertionError: Authorization: Bearer '+canary+'\n1 failed').content.error,undefined);
});

test('문법·인증 관련 질문을 보존하고 양쪽 변경 내용과 이벤트의 민감한 값만 가린다',async()=>{
  for(const value of ['MAX_CREDITS=18', 'def check(username: str):', 'const port = process.env.PORT || 3000;',
    'os.getenv("PORT")', 'JWT 인증 코드를 리팩터링하고 token 사용량 알려줘']){
    assert.equal(redactText(value),value);
    assert.equal(sensitive(value),false);
  }
  for (const value of [
    '연락 '+canary+'@example.org', '번호 010-3838-1456', '번호 990101-1234567',
    '요청 token='+canary, '토큰은 '+canary, '키 ghp_'+canary,
    '환경 NODE_ENV='+canary, '인증 --password "'+canary+' space"', '인증 "api_key":"'+canary+'"',
    '로그 https://test.invalid/object?X-Amz-Signature='+canary, '요청 Authorization: Bearer '+canary,
    '검사 이름: 김가람, 처리', '검사 Authorization: Token '+canary,
    '인사 저는 김가람입니다', '요청 Authorization: Digest nonce="'+canary+'"',
    '요청 Set-Cookie: id='+canary+'; Path=/', '코드 const password = "'+canary+' extra";',
    '인증 to\u200bken='+canary, '인증 token＝'+canary, '코드 api_key='+canary+' password='+canary,
  ]) {
    const input=value+'\nMAX_CREDITS=18로 검증해줘';
    const copy=redactText(input);
    assert.ok(copy?.includes('MAX_CREDITS=18로 검증해줘'),value);
    assert.ok(copy.includes('[가림]')&&!copy.includes(canary)&&!copy.includes('김가람'),value);
    assert.equal(redactText(copy),copy);
    assert.ok(!unsafeInput({question:copy}));
  }
  const j=memory();
  await j.record({actor:'AI',source:'file',type:'file.modify',content:{
    path:'logic.py',diff:{start:3,added:'x = 18 # contact a@example.org',removed:'x = 24 # contact b@example.org'}
  }});
  const diff=j.buffer[0].content.diff;
  assert.deepEqual(diff,{start:3,added:'x = 18 # contact [가림]',removed:'x = 24 # contact [가림]'});
  assert.deepEqual(filterEvidence(j.buffer[0],'raon',true).content.diff,diff);
  for(const value of ['.env.local 내용', '-----BEGIN PRIVATE KEY-----\n'+canary+'\n-----END PRIVATE KEY-----',
    'password:\n'+canary,'\x1b[201~\rtest','email@example.org', '제 이름은 김가람입니다', 'cookie: '+canary,
    'cat ~/.codex/auth.json', 'password="unterminated '+canary,'echo $MY_SECRET', 'printenv']){
    assert.equal(redactText(value),null);
  }
});
test('테스트 명령의 환경값은 제외하고 테스트 종류와 결과를 보존한다',()=>{
  const runs=new Runs(), recorded=[];
  const run=runs.start('NODE_ENV='+canary+' npm test');
  assert.equal(run.text,'[가림] npm test');
  run.output='VITEST\nTests  2 passed';
  runs.finish(run,0,event=>recorded.push(event));
  assert.equal(recorded[0].type,'test.result');
  assert.equal(recorded[0].content.framework,'vitest');
  assert.equal(recorded[0].content.passed,2);
  assert.equal(redactText('Authorization: Bearer private-canary, 최대 학점 검증해줘'),'[가림], 최대 학점 검증해줘');
  const numeric=runs.start('PORT=8765 pytest');
  assert.equal(numeric.text,'[가림] pytest');
  numeric.output='FAILED '+canary+'::test\nAssertionError: '+canary+'\n1 failed';
  runs.finish(numeric,1,event=>recorded.push(event));
  assert.equal(recorded[2].content.failed,1);
  assert.ok(!JSON.stringify(recorded).includes(canary));
});
test('방금 바뀐 파일은 저장 알림을 기다리되 정한 횟수 뒤에는 기록한다',()=>{
  const now=1_000_000;
  const at=changedAt=>({stamp:['dev','ino',1,changedAt,changedAt].join('/')});
  const tracker=new Snapshots(null,null,1000,()=>{});
  assert.equal(tracker.shouldWait('a',at(now-100),false,now),true);
  assert.equal(tracker.shouldWait('a',at(now-100),false,now),true);
  assert.equal(tracker.shouldWait('a',at(now-100),false,now),false,'계속 바뀌는 파일도 기록한다');
  assert.equal(tracker.shouldWait('b',at(now-5000),false,now),false,'오래전에 바뀐 파일은 바로 기록한다');
  tracker.direct.set('c',{});
  assert.equal(tracker.shouldWait('c',at(now),true,now),false,'알림이 온 파일은 바로 기록한다');
  assert.equal(tracker.shouldWait('d',null,false,now),true);
  assert.equal(tracker.shouldWait('d',null,false,now),false,'지운 파일은 한 번만 기다린다');
  tracker.running.set('t',{toolCallId:'t',startedAt:now-500});
  assert.equal(tracker.shouldWait('e',at(now-100),true,now),false,'AI 도구가 끝난 직후에는 그 도구에 잇는다');
  assert.equal(tracker.shouldWait('e',at(now-100),false,now),true,'도구가 도는 중의 주기 검사는 기다린다');
});

test('앞 묶음 전송 실패와 무관하게 생성·수정·삭제 차이를 보내고 미수신 묶음만 다시 보낸다',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sphinx-diff-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const meta={provider:'pi',generation:1,evidenceEnabled:true,sequence:0,batchNumber:0};
  const sent=new Map();
  const j=new Journal(async(_,batch)=>{
    sent.set(batch.batchNumber,batch.events);
    if(batch.batchNumber===1)throw Error('offline');
    return {batchNumber:batch.batchNumber,acceptedThrough:0,missing:[[1,1]]};
  },dir);
  await j.open(meta);
  const turnId=randomUUID(), toolCallId=randomUUID();
  await j.record({source:'runner',actor:'USER',type:'chat.send',content:{text:'변경',requestId:turnId}});
  const diffs=[];
  for(const [type,removed,added] of [['file.create','','첫째'],['file.modify','첫째','둘째'],['file.delete','둘째','']]){
    const diff={start:0,removed,added};
    diffs.push(diff);
    await j.record({source:'file',actor:'AI',type,turnId,toolCallId,fileChangeId:randomUUID(),content:{path:'main.ts',diff}});
  }
  await j.record({source:'runner',actor:'AI',type:'chat.answer',content:{text:'완료',requestId:turnId}});
  await assert.rejects(j.flush(),/offline/);
  assert.deepEqual(sent.get(2).map(e=>e.content.diff),diffs);
  assert.ok(sent.get(2).every(e=>e.turnId===turnId&&e.toolCallId===toolCallId&&e.fileChangeId));
  assert.equal(sent.get(3)[0].sequence,5);
  const pending=async()=> (await readdir(dir)).filter(n=>n.endsWith('.json'));
  assert.deepEqual(await pending(),['1.json']);
  let through=0;
  const resumed=new Journal(async(_,batch)=>{
    assert.deepEqual(batch.events,sent.get(1));
    return {batchNumber:1,acceptedThrough:through,missing:[]};
  },dir);
  await resumed.open({...meta,sequence:5,batchNumber:3});
  assert.equal(await resumed.flush(),false);
  assert.deepEqual(await pending(),['1.json']);
  through=5;
  assert.equal(await resumed.flush(),true);
  assert.deepEqual(await pending(),[]);
});

test('분할된 파일 변경의 모든 조각을 같은 저장 작업과 연결한다',async()=>{
  const j=memory('pi');
  const parent=randomUUID(), fileChangeId=randomUUID();
  await j.record({source:'runner',actor:'AI',type:'file.write',link:parent,content:{path:'large.ts'}});
  for (const offset of [0,196608]) {
    await j.record({source:'file',actor:'AI',type:'file.modify',parent,fileChangeId,
      content:{path:'large.ts',diff:{offset,removed:'이전',added:'이후'}}});
  }
  assert.deepEqual(j.buffer.slice(1).map(e=>e.parentSequence),[1,1]);
  assert.ok(j.buffer.slice(1).every(e=>!e.omittedReason));
});
