// Test-only Sphinx sessions already consented by their owners. Never sign in,
// send a prompt, read a personal CLI token or print response bodies here.
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';

const { origin,problemId,problemVersionId }=JSON.parse(process.env.SPHINX_CHECK);
const cookies=JSON.parse(process.env.SPHINX_CHECK_SESSIONS);
const run=process.env.SPHINX_RUN;
const load=process.env.EKS_ACTION==='load';
const size=load?16:1;
const result={admissions:[],latencyMs:[],requestMetrics:[],errors:0,attempts:[],requests:0,startedAt:new Date().toISOString()};
const sockets=new Set();
const check=(ok)=>{if(!ok)throw Error('validation')};
const started=Date.now();
async function until(probe,timeout=30000){
 const end=Date.now()+timeout;
 do{
  const value=await probe();
  if(value)return value;
  await delay(250);
 }while(Date.now()<end);
 throw Error('timeout');
}
async function api(user,path,body,key,expectError=false){
 const cookie=cookies[user];
 const sequence=result.requests++;
 const metric={sequence,elapsedMs:Date.now()-started,ok:false};
 result.requestMetrics.push(metric);
 const before=performance.now();
 try{
 const response=await fetch(origin+'/api/v1/attempts'+path,{
   method:body===undefined?'GET':'POST',
   headers:{cookie,origin,...(body!==undefined?{'content-type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},
   body:body!==undefined?JSON.stringify(body):undefined,
   redirect:'error',signal:AbortSignal.timeout(30000),
 });
 const data=await response.json();
 check(expectError?!response.ok:response.ok);
 metric.ok=true;
 return data;
 }finally{metric.ms=Math.round(performance.now()-before)}
}

async function attach(candidate){
 const {user,id}=candidate;
 const {ticket,wsUrl}=await api(user,'/'+id+'/tickets',{});
 check(wsUrl===origin.replace('https://','wss://')+'/ws/v1/attempts/'+id);
 const messages=[];
 const before=performance.now();
 const ws=new WebSocket(wsUrl,{origin,headers:{cookie:cookies[user]},followRedirects:false,handshakeTimeout:10000});
 sockets.add(ws);
 ws.on('error',()=>{});
 ws.on('message',raw=>messages.push(JSON.parse(raw.toString())));
 ws.once('close',()=>sockets.delete(ws));
 await once(ws,'open',{signal:AbortSignal.timeout(12000)});
 ws.send(JSON.stringify({type:'auth',ticket}));
 const wait=(type,filter=()=>true)=>until(()=>{
  check(ws.readyState===WebSocket.OPEN);
  const i=messages.findIndex(m=>m.type===type&&filter(m));
  if(i>=0)return messages.splice(i,1)[0];
 });
 const send=(type,data={},requestId)=>ws.send(JSON.stringify({type,data,requestId}));
 await wait('auth.ok');
 const state=await wait('session.state');
 result.latencyMs.push(Math.round(performance.now()-before));
 return {send,wait,state,ws};
}

async function open(candidate){
 const {user,id}=candidate;
 await until(async()=>{
   const current=await api(user,'/'+id);
   check(['PREPARING','READY','QUEUED'].includes(current.state)&&!current.deadlineAt);
   if(current.state==='READY')return true;
   await delay(1750);
 },330000);
 const metric=result.admissions[user];
 metric.admittedMs=Date.now()-started;
 metric.readyMs=Date.now()-candidate.requested;
 const link=await attach(candidate);
 if(!link.state.provider)link.send('login.choose',{provider:'raon'});
 if(!link.state.loginReady)await link.wait('session.state',m=>m.loginReady&&m.provider==='raon');
 const state=await api(user,'/'+id+'/start',{provider:'raon',model:'raon-1-mini'});
 check(state.state==='RUNNING');
 const path='sphinx-'+run+'.txt';
 const marker=randomUUID();
 link.send('file.write',{path,text:marker},randomUUID());
 await link.wait('file.saved');
 const closed=once(link.ws,'close',{signal:AbortSignal.timeout(12000)});
 link.ws.close();
 await closed;
 await delay(500);
 const second=await attach(candidate);
 const requestId=randomUUID();
 second.send('file.read',{path},requestId);
 const file=await second.wait('file.content',m=>m.requestId===requestId);
 check(file.text===marker);
 candidate.link=second;
 candidate.marker=marker;
 candidate.path=path;
 if(load){
  second.send('terminal.open');
  await second.wait('terminal.opened',m=>m.terminal==='bash');
  second.send('terminal.input',{terminal:'bash',text:'printf "int main(void){return 0;}" > check.c && cc check.c -o check && ./check && printf "%s%s\\n" BUILD_ OK\r'});
  await second.wait('terminal.output',m=>m.text.includes('BUILD_OK'));
 }
}

async function finish(candidate){
 const {user,id,link}=candidate;
 const req=randomUUID(),body={stopActiveRun:false,confirmWarnings:true};
 const receipt=await api(user,'/'+id+'/submit',body,req);
 const replay=await api(user,'/'+id+'/submit',body,req);
 check(receipt.submissionId&&receipt.submissionId===replay.submissionId);
 await until(async()=>{
   const data=await api(user,'/'+id);
   check(!data.fallbackAt&&!data.logsIncomplete);
   if(data.state==='SUBMITTED')return true;
   check(data.state==='SUBMITTING');
   await delay(1500);
 },150000);
 link.ws.close();
}
async function runChecks(){
 check(/^https:\/\/[a-z0-9.-]+$/.test(origin)&&/^[a-z0-9._-]+$/i.test(problemId)&&
       /^[0-9]+-[0-9]+$/.test(run)&&Array.isArray(cookies)&&cookies.length===size&&
       cookies.every(c=>typeof c==='string'&&c.length>20)&&new Set(cookies).size===size);
 const candidates=[];
 // Never approve consent or enter a real member's existing workspace.
 for(let user=0;user<size;user++){
  const consent=await api(user,'/consent');
  const {attempt}=await api(user,'/latest/'+problemId);
  check(!consent.required&&!consent.training&&(!attempt||['SUBMITTED','ABANDONED','INCOMPLETE','INVALIDATED'].includes(attempt.state)));
 }
 for(let user=0;user<size;user++){
  const requested=Date.now();
  const item=await api(user,'',{problemId,problemVersionId},'eks-test-'+run+'-'+user,user===15);
  if(user===15){check(item.code==='CAPACITY');result.overflowBlocked=true;break}
  check(!result.attempts.includes(item.attemptId));
  result.attempts.push(item.attemptId);
  candidates.push({id:item.attemptId,user,requested});
  result.admissions.push({user,createdMs:Date.now()-started,state:item.state});
  if(user>=10){
    const q=await api(user,'/'+item.attemptId);
    check(q.state==='QUEUED'&&q.queuePosition===user-9&&!q.deadlineAt&&!q.prepareUntil);
  }
  if([0,2,4,9].includes(user)){
    const batch=candidates.filter(c=>!c.link);
    await Promise.all(batch.map(open));
    await delay(8000);
  }
 }
 if(load){
   check((await api(1,'/'+candidates[0].id,undefined,undefined,true)).code!==undefined);
   for(const c of candidates.slice(0,10)){
     const req=randomUUID();
     c.link.send('file.read',{path:c.path},req);
     const file=await c.link.wait('file.content',m=>m.requestId===req);
     check(file.text===c.marker);
   }
   for(let n=0;n<5;n++){
     await finish(candidates[n]);
     await open(candidates[10+n]);
   }
 }
 await Promise.all(candidates.slice(load?5:0).map(finish));
}
try{await runChecks()}
catch{result.errors++;process.exitCode=1}
finally{
 for(const ws of sockets)ws.terminate();
 result.durationMs=Date.now()-started;
 result.httpErrors=result.requestMetrics.filter(m=>!m.ok).length;
 result.httpErrorRate=result.requests?result.httpErrors/result.requests:null;
 console.log(JSON.stringify(result));
}
