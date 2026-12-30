// Real Nest processes, role grants, ES256, HTTP/WS, Redis and versioned S3.
// Simulated external boundaries: the ALB, Kubernetes, Next's public JWKS and a local user.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createHash,generateKeyPairSync,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync,readFileSync} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {SignJWT} from 'jose';
import {Client} from 'pg';
import {createClient} from 'redis';
import {S3Client,CreateBucketCommand,PutBucketVersioningCommand,PutObjectCommand,GetObjectCommand} from '@aws-sdk/client-s3';
import {ACCESS_TOKEN_ALGORITHM,ACCESS_TOKEN_ISSUER,ACCESS_TOKEN_AUDIENCE,ACCESS_COOKIE_SUFFIX,SECURE_COOKIE_PREFIX,JWKS_PATH,workspaceConsentVersion} from '@project-c/contracts';
import {cluster} from './cluster.mjs';

const origin='https://practice.example.test';
const problemId='eks-system-'+randomUUID();
const problemVersionId=randomUUID();
const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const signingKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({type:'pkcs8',format:'pem'});
const tls='/etc/sphinx/collector/';
const cert=tls+'tls.crt';
const fixture=JSON.parse(readFileSync(new URL('../fixture.json',import.meta.url))).attempt;
const database=(role)=>'postgres://sphinx_dev_'+role+':integration-only@postgres:5432/sphinx_dev';
const redis='redis://cache:6379';
const cache=createClient({url:redis});
const bucket='integration-'+randomUUID();
const storage={AWS_REGION:'us-east-1',AWS_ENDPOINT_URL_S3:'http://storage:9000',AWS_ACCESS_KEY_ID:'localtest',AWS_SECRET_ACCESS_KEY:'fixture-only'};
const s3=new S3Client({region:storage.AWS_REGION,endpoint:storage.AWS_ENDPOINT_URL_S3,forcePathStyle:true,
  credentials:{accessKeyId:storage.AWS_ACCESS_KEY_ID,secretAccessKey:storage.AWS_SECRET_ACCESS_KEY}});
const db=new Client({connectionString:database('migrate')});
const children=[];
const roles=new Set();
let cookies,adapter,relayA,started=false,jobKey,firstCache=false,blockedBeforeReady=false,assigned;
const runtime='sphinx-dev-offline';
const services={api:4000,worker:4001,a:4002,b:4003};
const put=(Key,Body)=>s3.send(new PutObjectCommand({Bucket:bucket,Key,Body}));
const fetchObject=async(Key)=>Buffer.from(await(await s3.send(new GetObjectCommand({Bucket:bucket,Key}))).Body.transformToByteArray());
const sha=data=>createHash('sha256').update(data).digest('hex');
const root='practice-materials/'+problemId+'/v1/';
const run='1000-1';

async function eventually(fn,message,timeout=60000){
 const stop=Date.now()+timeout;
 while(Date.now()<stop){if(await fn())return;await delay(500)}
 throw Error(message);
}

async function seed(){
 await cache.connect();
 await s3.send(new CreateBucketCommand({Bucket:bucket}));
 await s3.send(new PutBucketVersioningCommand({Bucket:bucket,VersioningConfiguration:{Status:'Enabled'}}));
 const example=Buffer.from('starter from S3\n');
 await put(root+'objects/'+sha(example),example);
 await put(root+'manifest.json',JSON.stringify({files:[{path:'starter.txt',size:example.length,sha256:sha(example)}]}));
 await db.connect();
 const {rows:[user]}=await db.query("insert into identity_users (provider,subject,name) values ('github',$1,'Local fixture') returning id,name",[randomUUID()]);
 await db.query("insert into problems (id,source) values($1,'internal')",[problemId]);
 await db.query(`insert into problem_versions (id,problem_id,number,state,title,client,job,audience,request,duration_seconds,details,rights,rights_basis,checked_at,published_at,materials_key)
    values ($1,$2,1,'PUBLISHED','Practice','Traffic office','Engineering','Public','Check the starter file',3600,$3,'serve','test',now(),now(),$4)`,
    [problemVersionId,problemId,{statement:'Read the starter file.'},root+'manifest.json']);
 await db.query('update problems set listed=true,current_version_id=$1 where id=$2',[problemVersionId,problemId]);
 const auth=await new SignJWT({name:user.name}).setProtectedHeader({alg:ACCESS_TOKEN_ALGORITHM})
    .setSubject(user.id).setIssuer(ACCESS_TOKEN_ISSUER).setAudience(ACCESS_TOKEN_AUDIENCE).setIssuedAt().setExpirationTime('15m').sign(key.privateKey);
 cookies=SECURE_COOKIE_PREFIX+ACCESS_COOKIE_SUFFIX+'='+auth;
 const web=http.createServer((req,res)=>{
    if(req.url!==JWKS_PATH){res.writeHead(404).end();return}
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({keys:[{...key.publicKey.export({format:'jwk'}),alg:ACCESS_TOKEN_ALGORITHM,use:'sig'}]}));
 });
 web.listen(3000,'127.0.0.1');
 await once(web,'listening');
}

async function httpCall(path,method='GET',body){
 return fetch('http://127.0.0.1:4000'+path,{method,
    headers:{origin,cookie:cookies,'content-type':'application/json'},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)});
}
function provision(){
 mkdirSync(tls,{recursive:true});
 execFileSync('openssl',['req','-x509','-nodes','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
   '-days','1','-subj','/CN=practice.example.test','-addext','subjectAltName=DNS:practice.example.test,DNS:kubernetes.default.svc,DNS:collector.dev.svc',
   '-keyout',tls+'tls.key','-out',cert],{stdio:'ignore'});
}
async function front(){
 adapter=await cluster(readFileSync(cert));
 const server=https.createServer({cert:readFileSync(cert),key:readFileSync(tls+'tls.key')},(req,res)=>{
   if(req.headers.host==='kubernetes.default.svc'){
     adapter.respond(req,res).catch(()=>{console.error('invalid Kubernetes request',req.method);res.writeHead(500).end()});
     return;
   }
   if(!req.url.startsWith('/api/')){res.writeHead(404).end();return}
   const out=http.request({host:'127.0.0.1',port:4000,path:req.url,method:req.method,headers:req.headers},response=>{
     const chunks=[];
     response.on('data',part=>chunks.push(part));
     response.on('end',async()=>{
       const data=Buffer.concat(chunks);
       if(response.statusCode>=400)console.log('unexpected API response',req.method,response.statusCode,JSON.parse(data).code);
       if(req.url==='/api/v1/attempts'&&response.statusCode===202){
         assigned=JSON.parse(data).attemptId;
         jobKey='sphinx:workspace:'+assigned;
         const check=await httpCall('/api/v1/attempts/'+assigned+'/tickets','POST',{});
         blockedBeforeReady=check.status===409;
       }
       if(req.url.endsWith('/start')&&response.statusCode===200){
         const status=JSON.parse(data);
         started=!!status.pinnedProblem?.sections?.length;
       }
       res.writeHead(response.statusCode,response.headers);res.end(data);
     });
   });
   out.on('error',()=>res.writeHead(503).end());
   req.pipe(out);
 });
 server.on('upgrade',(req,client,head)=>{
   client.on('error',()=>client.destroy());
   const name=roles.size?'b':'a';
   if(name==='b')relayA.kill('SIGTERM');
   roles.add(name);
   const upstream=net.connect(services[name],'127.0.0.1',()=>{
     upstream.write('GET '+req.url+' HTTP/1.1\r\n'+Object.entries(req.headers).map(([k,v])=>k+': '+v+'\r\n').join('')+'\r\n');
     if(head.length)upstream.write(head);
     client.pipe(upstream).pipe(client);
   });
   upstream.on('error',()=>client.destroy());
   client.on('close',()=>upstream.destroy());
   upstream.on('close',()=>client.destroy());
 });
 server.listen(443,'0.0.0.0');
 await once(server,'listening');
}

function launch(name){
 const role=['a','b'].includes(name)?'relay':name;
 const env={
   PATH:process.env.PATH, NODE_ENV:'production', PORT:String(services[name]),MODELS_DIR:'/tmp/models',
   DATABASE_URL:database(role),S3_BUCKET:bucket,AWS_EC2_METADATA_DISABLED:'true',
   WORKSPACES_ENABLED:'true',PROBLEM_CATALOG_ENABLED:'true',WORKSPACE_RUNTIME:'kubernetes',
   WORKSPACE_ROLE:role, WORKSPACE_RUNTIME_ID:runtime,WORKSPACE_ENVIRONMENT:'dev',
   WEB_ORIGIN:'http://127.0.0.1:3000',WORKSPACE_WEB_ORIGIN:origin,WORKSPACE_SIGNING_KEY:signingKey,
   WORKSPACE_REDIS_URL:name==='b'?'redis://127.0.0.1:1':redis,
   WORKSPACE_PRIVATE_BUCKET:bucket,
   ...(role==='api'?{RAON_API_KEY:'local-unused'}:{}),
   ...(role==='worker'?{WORKSPACE_INTERNAL_ORIGIN:'https://collector.dev.svc:4443',WORKSPACE_INTERNAL_CA:readFileSync(cert,'utf8')}:{}),
   ...(role==='relay'?{}:{...storage,WORKSPACE_POD_SPEC:JSON.stringify({namespace:'sphinx-attempts-dev',...fixture,provider:'choice'})}),
 };
 const child=spawn(process.execPath,['apps/api/dist/main.js'],{env,stdio:['ignore','pipe','pipe']});
 for(const stream of [child.stdout,child.stderr])stream.on('data',part=>{
    // Never forward errors containing connection strings, request bodies or authentication data.
    for(const label of ['Nest application successfully started','ExceptionHandler','EADDRINUSE','EACCES','MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND','UnknownDependenciesException','QueryFailed','database permission','응시 작업 재시도','응시 상태 조회 실패','제출 검증 실패','응시 작업 처리 실패','Redis 연결 실패']){
      if(part.includes(label))console.log(name,label);
    }
 });
 child.once('exit',code=>console.log(name,'stopped',code));
 children.push(child);
 if(name==='a')relayA=child;
}

async function verify(){
 const consent=await httpCall('/api/v1/attempts/consent','POST',{version:workspaceConsentVersion,required:true,training:false});
 assert.ok(consent.ok,'local user consent');
 assert.equal((await httpCall('/api/health/ready')).status,200,'database role grants');
 assert.equal((await httpCall('/internal/v1/attempts/'+randomUUID()+'/heartbeat')).status,404,'private collector is not exposed');
 const client=spawn(process.execPath,['infra/eks/ops/acceptance.mjs'],{env:{
   NODE_EXTRA_CA_CERTS:cert,SPHINX_CHECK:JSON.stringify({origin,problemId,problemVersionId}),SPHINX_RUN:run,
   SPHINX_CHECK_SESSIONS:JSON.stringify([cookies]),EKS_ACTION:'test'},stdio:['ignore','pipe','pipe']});
 children.push(client);
 let report='';
 client.stdout.on('data',data=>{report+=data});
 client.stderr.resume();
 const check=setInterval(async()=>{
  if(!assigned)return;
  const {rows:[a]}=await db.query('select state,task_id,notice from workspaces where id=$1',[assigned]);
  if(a?.task_id&&a.task_id!==adapter.uid)throw Error('assignment changed');
  if(a?.state==='RUNNING'&&await cache.exists(jobKey))firstCache=true;
  if(a)console.log('attempt',a.state,'relays',roles.size,'jobs',adapter.metrics.job);
 },4000);
 const [status]=await once(client,'exit',{signal:AbortSignal.timeout(180000)});
 clearInterval(check);
 const metrics=JSON.parse(report);
 console.log('HTTP requests',metrics.requests,'errors',metrics.httpErrors,'connections',metrics.latencyMs.length);
 assert.equal(status,0,'acceptance process');
 assert.equal(metrics.errors,0);
 assert.ok(started&&blockedBeforeReady,'problem visibility and ticket gating');
 assert.equal(roles.size,2);
 assert.ok(firstCache,'initial relay should use Redis');
 await eventually(async()=>{
   const {rows:[a]}=await db.query('select * from workspaces where id=$1',[assigned]);
   if(!a?.cleaned_at)return false;
   assert.equal(a.state,'SUBMITTED');
   assert.ok(!a.task_id&&a.submission_ref&&!a.logs_incomplete&&!a.fallback_at&&a.last_sequence>0);
   const manifest=JSON.parse(await fetchObject(a.submission_ref));
   assert.deepEqual(manifest.files.map(f=>f.path).sort(),['sphinx-'+run+'.txt','starter.txt']);
   for(const f of manifest.files){
     const content=await fetchObject(a.submission_ref.replace(/manifest.json$/,'objects/'+f.sha256));
     assert.ok(sha(content)===f.sha256);
   }
   console.log('verified files',manifest.files.length,'events',a.last_sequence,'batches',a.last_batch);
   return true;
 },'cleanup');
 assert.equal(await cache.exists(jobKey),0);
 assert.deepEqual(adapter.metrics,{job:1,assigned:1,deleted:1});
 console.log('PASS: DB roles, signed tickets, ready gate, relay switch, Redis outage, S3 restore, submit, replay, cleanup');
}

try{
 provision();await seed();await front();
 for(const [name,port] of Object.entries(services)){
   console.log('starting',name);
   launch(name);
   const child=children.at(-1);
   let last=0;
   await eventually(async()=>{
     assert.ok(child.exitCode===null,name+' exited before startup');
     const status=await fetch('http://127.0.0.1:'+port+'/readyz',{signal:AbortSignal.timeout(5000)}).then(r=>r.status,()=>0);
     if(status!==last)console.log(name,'readyz',status);
     last=status;
     return status===200;
   },name+' readiness',180000);
 }
 console.log('API, worker and both relays ready');
 await verify();
 process.exitCode=0;
}catch(error){
 console.error(error.name,error.code||'',error.message?.includes('://')?'integration failure':String(error.message).slice(0,150));
 process.exitCode=1;
}finally{
 for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');
 await delay(500);
 process.exit(process.exitCode);
}
