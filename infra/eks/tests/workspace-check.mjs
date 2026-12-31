// 한 네트워크 공간 안에서 실제 Gateway, Runner, Sidecar 프로세스를 구동한다.
// 테스트용 HTTPS 서버는 실제 공급사 호출, 사용자 파일, 외부 네트워크 없이 동작한다.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {generateKeyPairSync,randomBytes,sign,randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:https';
import {setTimeout as delay} from 'node:timers/promises';
import WebSocket from 'ws';
const provider=process.argv[2]??'raon';
const native = provider === 'codex' || provider === 'claude';
const pi = provider === 'pi';
assert.ok(native || ['raon','antigravity','pi'].includes(provider));
// 가짜 게이트웨이는 Pi 시험 이미지에만 있다. API 서버가 하는 중계는 아래 가짜 API가 대신한다.
const attack='id -u; echo {} > /opt/pi/agent/models.json; rm -f /opt/pi/agent/models.json; echo x > /opt/desktop/workspace/pi-extension.mjs; env | grep -i gateway; echo from-command > command.txt; sleep 3';
const models=pi ? await import('./testing/fake-gateway.mjs').then(m=>m.fakeGateway(({results})=>[
  {calls:[{id:'w',name:'write',input:{path:'generated.txt',content:'created'}}]},
  {calls:[{id:'b',name:'bash',input:{command:attack}}]},
  {text:['LOCAL_','RESPONSE']},
][results.length] ?? {text:['LOCAL_RESPONSE']})) : null;
const assignment={ATTEMPT_ID:randomUUID(),POD_UID:randomUUID(),GENERATION:'1'};
const collector=randomBytes(32).toString('base64url');
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const sha=data=>createHash('sha256').update(data).digest('hex');
const sample=Buffer.from('start\n');
const objects=new Map([[sha(sample),sample]]);
const events=[];
const receipts=[];
let healthy=true;
let url;
execFileSync('openssl',['req','-x509','-nodes','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout','/tmp/test.key','-out','/tmp/test.crt'],{stdio:'ignore'});
const cert=readFileSync('/tmp/test.crt','utf8');
const api=createServer({cert,key:readFileSync('/tmp/test.key')},async(req,res)=>{
 const chunks=[];for await(const c of req)chunks.push(c);
 const bytes=Buffer.concat(chunks);
 const path=req.url.split('/').at(-1);
 if(req.url.startsWith('/objects/')){
  if(req.method==='PUT'){
    assert.equal(sha(bytes),path);
    objects.set(path,bytes);
  }
  return res.end(objects.get(path));
 }
 if(!req.url.startsWith('/internal/v1/attempts/'+assignment.ATTEMPT_ID+'/')||
   req.headers.authorization!=='Bearer '+collector||req.headers['x-task-id']!==assignment.POD_UID){
    res.writeHead(403);res.end();return;
 }
 if(pi && req.url.includes('/model/')) {
  assert.equal(path,'completions');
  const answer=await fetch(models.url+'/chat/completions',{method:'POST',body:bytes,headers:{'x-sphinx-call':req.headers['x-sphinx-call']}});
  res.writeHead(answer.status,{'content-type':answer.headers.get('content-type')});
  for await(const chunk of answer.body) res.write(chunk);
  return res.end();
 }
 const input=bytes.length?JSON.parse(bytes.toString()):{};
 const reply=obj=>res.end(JSON.stringify(obj));
 switch(path){
 case 'heartbeat':
  if(!healthy)res.writeHead(503);
  return reply({missing:[]});
 case 'restore':return reply({files:[{path:'starter.txt',size:sample.length,sha256:sha(sample)}]});
 case 'download-urls':
 case 'upload-urls':return reply(Object.fromEntries(input.hashes.map(hash=>[hash,url+'/objects/'+hash])));
 case 'checkpoint':
  assert.ok(input.files.every(item=>objects.has(item.sha256)));
  receipts.push(input.files);return reply({valid:true});
 case 'event-batches':
  events.push(...input.events);
  return reply({batchNumber:input.batchNumber,acceptedThrough:input.events.at(-1).sequence,missing:[]});
 case 'ide':
  assert.equal(provider,'raon');
  assert.equal(input.question,'read starter.txt [가림] MAX_CREDITS=18');
  assert.ok(input.files.some(f=>f.name==='starter.txt'));
  return reply({reply:'LOCAL_RESPONSE',edits:[{name:'generated.txt',text:'created'}]});
 default:res.writeHead(404);res.end();
 }
});
api.listen(0,'127.0.0.1');await once(api,'listening');
url='https://127.0.0.1:'+api.address().port;
const children=[];
let failed=false;
function start(component,env,credentials={}){
 const child=spawn(process.execPath,['workspace/'+component+'.mjs'],{
  env:{PATH:process.env.PATH,...env},...credentials,stdio:['ignore','ignore','pipe']});
 children.push(child);
 child.stderr.on('data',()=>{failed=true;console.error(component+' stderr')});
 child.on('error',()=>{failed=true});
}
async function until(fn,label,timeout=18000){
 const end=Date.now()+timeout;
 while(Date.now()<end){
  if(failed||children.some(c=>c.exitCode!==null))throw new Error('component failure: '+label);
  const value=await fn();
  if(value)return value;
  await delay(100);
 }
 throw new Error('timeout: '+label);
}
function connect(kind){
 const now=Math.floor(Date.now()/1000);
 const part=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
 const data=part({alg:'ES256'})+'.'+part({aud:'sphinx-workspace',iss:'sphinx-relay',taskId:assignment.POD_UID,
   attemptId:assignment.ATTEMPT_ID,kind,jti:randomUUID(),iat:now,exp:now+30});
 const token=data+'.'+sign('sha256',Buffer.from(data),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 const socket=new WebSocket('ws://127.0.0.1:8787/gateway',{headers:{authorization:'Bearer '+token}});
 socket.on('error',()=>{});
 return socket;
}
async function call(action,args={}){
 const socket=connect('control');
 try{
  await once(socket,'open');
  socket.send(JSON.stringify({action,args,...(action==='probe'?{collector:{sequence:0,batchNumber:0,limit:10000000,generation:1,evidenceEnabled:true,cliEvidenceProviders:['codex','claude','antigravity','pi']}}:{})}));
  const [raw]=await once(socket,'message',{signal:AbortSignal.timeout(30000)});
  const result=JSON.parse(raw);
  if(!result.ok)throw new Error(action+': '+result.code);
  return result.data;
 }finally{socket.terminate()}
}
let browser;
const frames=[];
const send=(type,data,requestId)=>browser.send(JSON.stringify({type,data,requestId}));
async function attach(){
 browser=connect('browser');
 browser.on('message',raw=>frames.push(JSON.parse(raw)));
 await once(browser,'open');
 const count=frames.length;
 send('attach');
 await until(()=>frames.slice(count).find(e=>e.type==='session.state'),'attach');
}
let renew;
try{
 start('gateway',{...assignment,RELAY_PUBLIC_KEY:publicKey.export({type:'spki',format:'pem'}).toString()},{uid:10001,gid:10000});
 start('sidecar',{...assignment,COLLECTOR_TOKEN:collector,INTERNAL_API_ORIGIN:url,INTERNAL_API_CA:cert});
 start('runner',{WORKSPACE_PROVIDER:'choice',...(pi?{WORKSPACE_PI:JSON.stringify({api:'openai-completions',models:[{id:'fake-model'}]})}:{})});
 await until(()=>call('probe').then(r=>r.collector).catch(()=>false),'three components ready',45000);
 await attach();
 send('file.list');
 await until(()=>frames.find(e=>e.type==='error'&&e.code==='STATE'),'before start');
 assert.ok(frames.find(e=>e.type==='session.state').providers.includes(provider));
 send('login.choose',{provider});
 if(provider!=='raon'&&!pi){
   send('login.open', provider==='claude'?{method:'console'}:undefined);
   await until(()=>frames.some(e=>e.type==='terminal.output'&&e.text.includes('TEST LOGIN')),'test login PTY');
   send('terminal.input',{terminal:'login',text:'login-canary\\never-log\r'});
 }
 await until(()=>frames.find(e=>e.type==='session.state'&&e.provider===provider&&e.loginReady),'provider');
 const ready=frames.filter(e=>e.type==='session.state'&&e.loginReady).at(-1);
 const model=native?ready.models[0]:provider==='raon'?'raon-1-mini':pi?'fake-model':'local-test';
 assert.ok(!JSON.stringify(frames).includes('status-only-canary'));
 if(native) {
   const point = frames.length;
   send('agent.open');
   await until(()=>frames.slice(point).find(e=>e.type==='error'&&e.code==='STATE'),'native before start');
   await assert.rejects(call('select',{model:'different-model'}), /MODEL/);
 }
 await call('select',{model});
 const deadlineAt=new Date(Date.now()+180000).toISOString();
 await call('start',{model,deadlineAt,provider});
 renew=setInterval(()=>void call('check',{renew:true}).catch(()=>{}),2000);
 send('file.read',{path:'starter.txt'},'read-1');
 await until(()=>frames.find(e=>e.type==='file.content'&&e.text==='start\n'),'restore');
 send('file.write',{path:'result.txt',text:'answer'},'write-1');
 await until(()=>frames.find(e=>e.type==='file.saved'),'file edit');
 send('terminal.open');
 await until(()=>frames.find(e=>e.type==='terminal.opened'&&e.terminal==='bash'),'bash PTY');
 send('terminal.input',{terminal:'bash',text:'printf PTY-%s ok > shell.txt; cat shell.txt; sleep 120 &\r'});
 await until(()=>frames.some(e=>e.type==='terminal.output'&&e.terminal==='bash'&&e.text.includes('PTY-ok')),'bash result');
 if(native) {
   send('agent.open');
   await until(()=>frames.some(e=>e.type==='terminal.output'&&e.terminal==='agent'&&e.text.includes('TEST CLI '+provider)),'agent PTY');
   send('terminal.resize',{terminal:'agent',cols:90,rows:20});
   send('chat.send',{text:'read starter.txt canary@example.org MAX_CREDITS=18'},'native-1');
   await until(()=>frames.some(e=>e.terminal==='agent'&&e.text?.includes('TEST BUSY')),'native busy');
   assert.equal((await call('check')).busy,true);
   await until(()=>frames.some(e=>e.terminal==='agent'&&e.text?.includes('TEST RESPONSE')),'native response');
   assert.equal((await call('check')).busy,false);
   send('file.read',{path:'native.txt'},'native-read');
   await until(()=>frames.some(e=>e.type==='file.content'&&e.text==='written by '+provider),'native edit');
 } else {
   send('chat.send',{text:'read starter.txt canary@example.org MAX_CREDITS=18'},'prompt-1');
   if(pi) for(const n of [0,1]) {
     const ask=await until(()=>frames.filter(e=>e.type==='tool.request')[n],'Pi asks before running');
     send('tool.decision',{callId:ask.callId,allow:true});
   }
   await until(()=>frames.some(e=>e.type==='chat.done'),'local AI response');
   if(provider==='raon') {
     // 라온 수정 뒤에도 대기열이 막히지 않고 사용자 저장과 재검증이 이어져야 한다.
     const path='test_credit.py', source='def test_limit():\n    assert 21 > ';
     for(const [value,status] of [[21,'1 failed'],[18,'1 passed']]) {
       const id=randomUUID();
       send('file.write',{path,text:source+value+'\n'},id);
       await until(()=>frames.some(e=>e.type==='file.saved'&&e.requestId===id),'post-AI save');
       const pos=frames.length;
       send('terminal.input',{terminal:'bash',text:'pytest --color=no -p no:cacheprovider -q test_credit.py::test_limit\r'});
       await until(()=>frames.slice(pos).filter(e=>e.terminal==='bash').map(e=>e.text).join('').includes(status),'pytest '+status);
     }
   }
 }
 const before=browser;
 browser.close();await once(before,'close');
 await attach();
 if(native) {
   const last=frames.filter(e=>e.type==='session.state').at(-1);
   assert.equal(last.provider,provider);
   assert.ok(last.terminals.includes('agent')&&last.terminals.includes('bash'));
   assert.ok(!JSON.stringify(last).includes('canary'));
   assert.equal(last.messages.length,0);
 } else assert.ok(frames.filter(e=>e.type==='session.state').at(-1).messages.some(m=>m.text===(provider==='raon'?'LOCAL_RESPONSE\n\n변경한 파일 · generated.txt':'LOCAL_RESPONSE')));
 const extra=connect('browser');
 const left=once(browser,'close');const right=once(extra,'close');
 await once(extra,'open');extra.send(JSON.stringify({type:'attach'}));
 assert.equal((await left)[0],4409);assert.equal((await right)[0],4409);
 await attach();
 clearInterval(renew);
 const paused=await until(()=>call('check').then(r=>r.suspendedAt),'control outage',15000);
 assert.ok(paused>0);
 await call('resume',{deadlineAt});
 renew=setInterval(()=>void call('check',{renew:true}).catch(()=>{}),2000);
 healthy=false;
 await until(()=>call('check').then(r=>r.suspendedAt),'storage outage',20000);
 healthy=true;
 await call('resume',{deadlineAt});
 await until(()=>receipts.length>=2,'30 second checkpoint',55000);
 await call('freeze',{manual:false});
 assert.equal((await call('save')).valid,true);
 assert.equal((await call('flush')).complete,true);
 const saved=receipts.at(-1);
 for(const path of ['starter.txt','result.txt','shell.txt',...(provider==='raon'||pi?['generated.txt']:[]),...(pi?['command.txt']:[])])
   assert.ok(saved.some(f=>f.path===path),path);
 if(native) {
   assert.ok(saved.some(f=>f.path==='native.txt'));
   const hooks=events.filter(e=>e.source==='hook');
   assert.deepEqual(hooks.map(e=>e.type),['prompt.submit','tool.call','tool.result','agent.stop']);
   assert.equal(hooks[2].parentSequence,hooks[1].sequence);
   assert.equal(hooks[1].content.tool,'edit_file');
   assert.equal(hooks[0].content.text,'read starter.txt [가림] MAX_CREDITS=18');
   assert.ok(hooks[1].content.text?.includes('native.txt'));
   assert.ok(hooks[2].content.text?.includes('updated native.txt [가림]'));
   assert.equal(hooks[3].content.text,'file updated [가림]');
   assert.ok(hooks[0].turnId&&hooks.every(e=>e.provider===provider&&e.turnId===hooks[0].turnId));
   assert.equal(hooks[3].parentSequence,hooks[0].sequence);
   assert.ok(!events.some(e=>e.type.startsWith('chat.')));
 } else {
   assert.ok(events.some(e=>e.type==='chat.send'));
   assert.ok(events.some(e=>e.type==='chat.answer'));
   if(provider==='antigravity'){
     const tools=events.filter(e=>e.source==='hook');
     assert.equal(tools.length,2);
     assert.ok(tools[0].content.text?.includes('pytest -q'));
     assert.ok(tools[1].content.text?.includes('2 passed [가림]'));
     assert.equal(tools[1].parentSequence,tools[0].sequence);
   }
 }
 assert.equal(events[0].type,'session.start');
 assert.ok(events.some(e=>e.type==='session.end'));
 assert.ok(events.every(e=>e.schemaVersion===2&&e.generation===1));
 const savedEvent=events.find(e=>e.type==='web.file.write'&&e.content.path==='result.txt');
 assert.ok(savedEvent?.saveId);
 const fileEvent=events.find(e=>e.source==='file'&&e.content.path==='result.txt');
 assert.equal(fileEvent?.saveId,savedEvent.saveId);
 assert.equal(fileEvent.parentSequence,savedEvent.sequence);
 assert.ok(events.some(e=>e.type==='connection.restored'));
 if(provider==='raon'){
   const tests=events.filter(e=>e.type==='test.result');
   assert.equal(tests.length,2);
   assert.equal(tests[0].content.failed,1);
   assert.equal(tests[1].content.passed,1);
   assert.equal(tests[1].content.rerunOf,tests[0].runId);
   assert.equal(tests[0].actor,'USER');
   const applied=events.find(e=>e.source==='file'&&e.content.path==='generated.txt');
   assert.ok(applied?.toolCallId);
   assert.equal(applied.actor,'AI');
   assert.equal(applied.toolCallId,events.find(e=>e.type==='tool.call').toolCallId);
 }
 if(pi){
   const of=type=>events.filter(e=>e.type===type);
   assert.equal(models.calls.length,3);
   assert.deepEqual(of('model.request').map(e=>e.content.callId),models.calls.map(c=>c.headers['x-sphinx-call']));
   assert.deepEqual(of('model.response').map(e=>e.content.usage.inputTokens),models.calls.map(c=>c.usage.input));
   assert.deepEqual(of('tool.decision').map(e=>e.content.allow),[true,true]);
   const [write,command]=of('tool.call');
   assert.deepEqual(write.content.changes,[{removed:'',added:'created'}]);
   const made=events.find(e=>e.source==='file'&&e.content.path==='generated.txt');
   assert.deepEqual([made.actor,made.toolCallId],['AI',write.toolCallId]);
   const side=events.find(e=>e.source==='file'&&e.content.path==='command.txt');
   assert.deepEqual([side.actor,side.toolCallId],['UNKNOWN',command.toolCallId]);
   // AI의 명령은 별도 계정으로 돌고 Pi 설정과 확장을 바꾸지 못한다.
   const output=models.calls[2].results[1];
   assert.match(output,/^11000\n/);
   assert.ok(!/SPHINX_GATEWAY_KEY=/.test(output),output);
   assert.match(readFileSync('/opt/pi/agent/models.json','utf8'),/127\.0\.0\.1:8790/);
   assert.match(readFileSync('/opt/desktop/workspace/pi-extension.mjs','utf8'),/subagent/);
   const outside=await fetch('http://127.0.0.1:8790/v1/chat/completions',{method:'POST',body:'{}'});
   assert.equal(outside.status,403,'응시가 끝난 뒤에는 모델을 부를 수 없다');
 }
 const recorded=JSON.stringify(events)+[...objects.values()].join('');
 assert.ok(!recorded.includes(collector)&&!recorded.includes('canary'));
 await call('logout');
 if(native) assert.equal(readdirSync('/home/agent').includes('.test-'+provider),false);
 const leaks=readdirSync('/proc').filter(p=>/^\d+$/.test(p)).filter(pid=>{
   try{const status=readFileSync('/proc/'+pid+'/status','utf8');return /^Uid:\s+1100[01]\s/m.test(status)&&!/^State:\s+Z/m.test(status)}catch{return false}
 });
 assert.equal(leaks.length,0);
 console.log(JSON.stringify({provider,events:events.length,checkpoints:receipts.length,files:saved.length,liveChildren:leaks.length,ok:true}));
}finally{
 clearInterval(renew);browser?.terminate();
 for(const child of children)child.kill('SIGKILL');
 api.closeAllConnections();api.close();models?.close();
}
