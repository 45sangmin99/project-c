import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from './server.mjs';

const sample={channel:'cli',style:'brief',question:'질문',context:'문제',history:[],currentFile:'',clue:''};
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
  return {get,post};
}

test('only public assets and safe model status are served',async t=>{
  const {get}=await fixture(t);
  const home=await get('/');
  assert.equal(home.status,200);
  assert.match(await home.text(),/studio-chat.js/);
  for(const path of ['/.env','/.local/file-id','/server.mjs','/launch.mjs','/package.json']){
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

test('forwards the selected channel and sends only assistant output downstream',async t=>{
  const calls=[];
  const {post}=await fixture(t,async(url,init)=>{
    calls.push({url,auth:init.headers.Authorization,...JSON.parse(init.body)});
    return success();
  });
  const chat=await post({...sample,channel:'raon',history:[{text:'첫 질문',reply:'이전 답변'}],clue:'직접 확인한 정보'});
  assert.equal(chat.status,200);
  assert.deepEqual((await chat.text()).trim().split('\n').map(line=>JSON.parse(line)),
    [{text:'라온 응답'},{done:true,truncated:false}]);
  await (await post({...sample,currentFile:'notes.md\n내 메모'})).text();
  const [right,cli]=calls;
  assert.equal(right.url,'https://raon-api.krafton.ai/v1/chat/completions');
  assert.equal(right.auth,'Bearer test-only');
  assert.equal(right.model,'raon-1-mini');
  assert.equal(right.stream,true);
  assert.deepEqual(right.messages.map(m=>m.role),['system','user','assistant','user']);
  assert.match(right.messages.at(-1).content,/직접 확인한 정보/);
  assert.doesNotMatch(right.messages.at(-1).content,/내 메모/);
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
