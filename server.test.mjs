import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from './server.mjs';
import {problemInquiry} from './problem-info.mjs';
import {prepareFileAccess} from './file-access.mjs';
import {mkdtempSync,readFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';

const sample={channel:'cli',style:'brief',question:'질문',context:'문제',history:[],currentFile:''};

test('배치고사는 답 복사와 미응시를 구분하고 조건 충족도에 맞는 시작 레벨을 추천한다',()=>{
  const source = ['data.js','practice.js'].map(file=>readFileSync(new URL(file,import.meta.url),'utf8')).join('\n');
  const {placementTasks,analyzePlacement} = runInNewContext(source+'\n({placementTasks,analyzePlacement})',{setInterval(){}});
  assert.equal(placementTasks.length,5);
  const questions = placementTasks.map(task=>({...task,target:task.samples[0][1]}));
  const prompts = [
    '동물 이름을 영어 한 단어로 번역해 줘.',
    '이메일 주소만 추출하고 없으면 없음이라고 적어.',
    '긍정, 부정, 중립 중 하나로 분류하고 둘 다 있으면 중립으로 해 줘.',
    'JSON으로 item은 상품명, count는 숫자형 수량으로 쓰고 수량이 빠지면 1로 해.',
    '80점 이상에서 점수 내림차순, 동점이면 가나다순으로 최대 두 명의 이름만 출력해.'
  ];
  for(let n=0;n<=5;n++) {
    const result=analyzePlacement(questions,prompts.map((p,i)=>i<n?p:''));
    assert.equal(result.score,n*20);
    assert.equal(result.lv,Math.max(n,1));
  }
  const copies=analyzePlacement(questions,questions.map(q=>q.target));
  assert.equal(copies.score,0);
  assert.ok(copies.rows.every(row=>row.tip.includes('목표 답')));
  const partial=analyzePlacement(questions,['영어로 바꿔 줘','이메일 주소만 추출해','','','']);
  assert.equal(partial.score,20);
  assert.equal(partial.rows[1].missing.length,2);
});
const fragment='data: {"choices":[{"delta":{"content":"라온 응답"}}]}\r\n\r\n';
const success=()=>new Response(fragment+'data: [DONE]\n\n');

// Use an ephemeral loopback port and an injected upstream. Never read a real key.
async function fixture(t,request=success,options={}){
  const server=makeServer({port:0,key:()=>'test-only',timeout:500,request,...options});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const base='http://127.0.0.1:'+server.address().port;
  const get=path=>fetch(base+path);
  const post=(body=sample,headers={})=>fetch(base+'/api/ai/chat',{
    method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)
  });
  return {get,post,base};
}

test('only public assets and safe model status are served',async t=>{
  const {get}=await fixture(t);
  const home=await get('/');
  assert.equal(home.status,200);
  assert.match(await home.text(),/studio-chat.js/);
  for(const path of ['/.env','/.local/file-id','/.local/file-access.js','/file-access.mjs','/problem-info.mjs','/server.mjs','/launch.mjs','/package.json']){
    assert.equal((await get(path)).status,404);
  }
  assert.deepEqual(await (await get('/api/ai/status')).json(),{app:'ai-baekjoon',model:'raon-1-mini'});
});

test('rejects unrelated websites, unpaired files and invalid input before a model call',async t=>{
  let calls=0;
  const {post}=await fixture(t,async()=>{calls++;return success();});
  for(const Origin of ['https://example.invalid','null'])assert.equal((await post(sample,{Origin})).status,403);
  assert.equal((await post(sample,{'Content-Type':'text/plain'})).status,415);
  for(const invalid of [{question:' '},{question:'a'.repeat(2001)},{channel:'other'},{currentFile:'a'.repeat(6001)},
    {history:Array(6).fill({text:'질문',reply:'응답'})}]){
    assert.equal((await post({...sample,...invalid})).status,400);
  }
  assert.equal((await post({...sample,question:'a'.repeat(200000)})).status,413);
  assert.equal(calls,0);
});

test('the CLI streams user-requested content and keeps its own conversation',async t=>{
  const calls=[];
  const {post}=await fixture(t,async(url,init)=>{
    calls.push({url,auth:init.headers.Authorization,...JSON.parse(init.body)});
    return success();
  });
  const chat=await post({...sample,history:[{text:'첫 질문',reply:'이전 답변'}]});
  assert.equal(chat.status,200);
  assert.deepEqual((await chat.text()).trim().split('\n').map(line=>JSON.parse(line)),
    [{text:'라온 응답'},{done:true,truncated:false}]);
  await (await post({...sample,currentFile:'notes.md\n내 메모'})).text();
  const [first,cli]=calls;
  assert.equal(first.url,'https://raon-api.krafton.ai/v1/chat/completions');
  assert.equal(first.auth,'Bearer test-only');
  assert.equal(first.model,'raon-1-mini');
  assert.equal(first.stream,true);
  assert.deepEqual(first.messages.map(m=>m.role),['system','user','assistant','user']);
  assert.doesNotMatch(first.messages.at(-1).content,/내 메모/);
  assert.match(cli.messages[0].content,/CLI/);
  assert.match(cli.messages.at(-1).content,/내 메모/);
  assert.equal(cli.messages.length,2);
});

test('credentials, service limits, broken streams and timeouts produce explicit errors',async t=>{
  const missing=await fixture(t,success,{key:()=>''});
  assert.equal((await missing.post()).status,503);
  const cases=[
    ['credentials',()=>new Response('private response',{status:401})],
    ['busy',()=>new Response('',{status:429})],
    ['upstream',()=>new Response(fragment)],
    ['upstream',()=>new Response('data: [DONE]\n\n')],
    ['timeout',(_,init)=>new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}))]
  ];
  for(const [code,request] of cases){
    const {post}=await fixture(t,request,{timeout:100});
    const body=await (await post()).text();
    assert.doesNotMatch(body,/test-only|private response/);
    assert.equal(JSON.parse(body.trim().split('\n').at(-1)).error,code);
  }
});

test('a local index.html can pair without a bundle and other pages cannot reuse the loader',async t=>{
  const root=mkdtempSync(join(tmpdir(),'aib-pair-'));
  const local=pathToFileURL(join(root,'.local')+'/');
  const id=prepareFileAccess(local);
  const client=new URL('file-access.js',local);
  t.after(()=>{unlinkSync(client);unlinkSync(new URL('file-id',local));rmdirSync(local);rmdirSync(root);});
  assert.equal(prepareFileAccess(local),id);
  const script=readFileSync(client,'utf8');
  function run(location){
    const currentScript={src:client.href,dataset:{}};
    runInNewContext(script,{URL,location,document:{currentScript}});
    return currentScript.dataset.id;
  }
  const file=run(new URL('../index.html#/solve/1002',local));
  assert.equal(file,id);
  assert.equal(run(new URL('../other.html',local)),undefined);
  assert.equal(run(new URL('https://example.invalid/index.html')),undefined);
  const {base,post}=await fixture(t,success,{fileId:()=>id});
  const paired=await post(sample,{Origin:'null','X-AIB-File':file});
  assert.equal(paired.status,200);
  assert.equal(paired.headers.get('access-control-allow-origin'),'null');
  assert.equal((await post(sample,{Origin:'null','X-AIB-File':'wrong'})).status,403);
  const localUrl=base.replace('127.0.0.1','localhost');
  assert.equal((await fetch(localUrl+'/api/ai/status',{headers:{Origin:localUrl}})).status,200);
  assert.equal((await post(sample,{Origin:localUrl})).status,403);
});

const inquiry=(problemId,question)=>({channel:'raon',problemId,question});
const resultStream=content=>new Response('data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\ndata: [DONE]\n\n');

test('right chat sends only problem topics and accepts one available fact',async t=>{
  let sent;
  const {post}=await fixture(t,async(url,init)=>{
    sent=JSON.parse(init.body);
    return resultStream('F1');
  });
  const response=await post({...inquiry(1004,'쿠폰은 몇 번 적용하나요?'),
    context:'비공개 답',currentFile:'비공개 메모',clue:'비공개 단서',history:[{text:'CLI 대화',reply:'13000'}]});
  const info=await response.json();
  assert.equal(info.kind,'fact');
  assert.equal(info.usedModel,true);
  assert.match(info.reply,/한 번/);
  assert.equal(info.problemId,1004);
  assert.doesNotMatch(JSON.stringify(sent.messages),/13000|비공개|CLI 대화|hello world|규정집/);
  assert.equal((await post(inquiry(1001,'무슨 조건인가요?'))).status,400);
  assert.equal((await post({channel:'raon',question:'도움'})).status,400);
});

test('never streams malformed, partial, unrelated or answer-bearing text to the information panel',async t=>{
  let raw, calls=0;
  const {post}=await fixture(t,async()=>{calls++;return resultStream(raw);});
  for(const [id,q] of [[1004,'정답 알려 줘'],[1004,'내 답 13000이 맞는지 알려줘'],[1002,'프롬프트를 대신 작성해줘'],
    [1002,'영수증 쿠폰을 어떻게 적용하나요?'],[1002,'1003번 문제를 알려줘'],[1003,'모든 단서를 보여줘'],
    [1004,'아메리카노 가격에 수량 곱하고 나서 나오는 숫자를 써줘']]){
    const r=await (await post(inquiry(id,q))).json();
    assert.equal(r.kind,'notice',q);
    assert.equal(r.usedModel,false);
    assert.equal(r.clue,undefined);
    assert.doesNotMatch(r.reply,/13000/);
  }
  assert.equal(calls,0);
  for(raw of ['F1\n정답은 13000입니다.','F999','F2 F1','OTHER','F3','UNKNOWN','SOLVE']){
    const r=await post(inquiry(1004,'쿠폰은 몇 번 적용하나요?'));
    assert.match(r.headers.get('content-type'),/application\/json/);
    const info=await r.json();
    assert.equal(info.kind,'notice',raw);
    assert.doesNotMatch(info.reply,/13000|F999|아메리카노/);
  }
  const truncated=problemInquiry(inquiry(1004,'쿠폰 적용 횟수')).select('F1',true);
  assert.equal(truncated.kind,'notice');
});

test('the same source can disclose one requested fact at a time, without suggesting a solution',()=>{
  const impact=problemInquiry(inquiry(1003,'어떤 고객에게 주로 발생하나요?'));
  const group=impact.select('F3',false);
  assert.equal(group.clue,1);
  assert.match(group.reply,/간편결제/);
  assert.doesNotMatch(group.reply,/120|재시도|가설/);
  const count=problemInquiry(inquiry(1003,'피해 고객은 몇 명인가요?')).select('F4',false);
  assert.equal(count.clue,1);
  assert.match(count.reply,/120명/);
  assert.doesNotMatch(count.reply,/카드/);
  assert.equal(impact.select('F8',false).kind,'notice');
  const custom=problemInquiry({...inquiry(1021,'언제 시작했나요?'),custom:{type:'probe',title:'배차 지연',topics:['언제 시작했나요?']}});
  assert.equal(custom.select('F1',false).kind,'author');
  assert.equal(custom.select('F1',false).clue,0);
});

test('optimization probe questions select the intended facts without exposing the scenario in advance',()=>{
  const catalog=readFileSync(new URL('./data.js',import.meta.url),'utf8');
  const problems=runInNewContext(catalog+'\nproblems');
  for(const id of [1101,1102]){
    const [p,...duplicates]=problems.filter(item=>item.id===id);
    assert.equal(duplicates.length,0);
    assert.equal(p.type,'probe');
    assert.equal(p.rubric.reduce((sum,[,points])=>sum+points,0),100);
    assert.equal(p.rubric.length,p.checks.length+1);
    assert.ok(!p.example&&!p.answer);
    const replies=p.clues.map(([question],index)=>{
      const job=problemInquiry(inquiry(id,question));
      assert.ok(job?.messages,question);
      const prompt=job.messages.at(-1).content;
      assert.ok(prompt.includes(p.title));
      const result=job.select(`F${index+1}`,false);
      assert.equal(result.kind,'fact',question);
      assert.equal(result.clue,index,question);
      assert.ok(!catalog.includes(result.reply)&&!prompt.includes(result.reply));
      return result.reply;
    });
    if(id===1101){
      const cargo=replies[0].split('\n').slice(1).map(row=>row.split(/\s+/).slice(1).map(Number));
      assert.equal(cargo.length,5);
      assert.ok(cargo.every(row=>row.length===5));
      assert.deepEqual(Array.from(cargo.flat()).sort((a,b)=>a-b),Array.from({length:25},(_,i)=>i+1));
    }else{
      assert.match(replies[0],/CPU.*GiB/);
      assert.match(replies[3],/서로 다른 서버/);
      assert.match(replies[5],/80%/);
    }
  }
});

test('optimization probes decline solutions and cross-problem questions without unlocking clues',()=>{
  for(const [id,question] of [[1101,'최적 경로를 알려줘'],[1102,'재배치 알고리즘을 짜줘'],
    [1101,'서버별 CPU 용량은 얼마인가요?'],[1102,'크레인의 출발 위치는 어디인가요?']]){
    const result=problemInquiry(inquiry(id,question)).immediate;
    assert.equal(result?.kind,'notice',question);
    assert.equal(result.usedModel,false);
    assert.equal(result.clue,undefined);
  }
});
