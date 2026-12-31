// This double implements only the Job, Secret and Pod requests used by ClusterClient.
// Containers have independent filesystems and share the gateway's network namespace.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';

export async function cluster(ca) {
  const account='/var/run/secrets/kubernetes.io/serviceaccount/';
  const token=randomBytes(32).toString('hex');
  mkdirSync(account,{recursive:true});
  writeFileSync(account+'ca.crt',ca);
  writeFileSync(account+'token',token,{mode:0o444});
  const podIP=(await lookup('gateway',{family:4})).address;
  const uid=randomUUID();
  let job,active=false,enabled=false,cleaned=false;
  const metrics={job:0,assigned:0,deleted:0};
  async function respond(req,res){
    assert.ok(req.headers.authorization==='Bearer '+token);
    const data=[]; for await(const part of req)data.push(part);
    const input=data.length?JSON.parse(Buffer.concat(data)):null;
    function reply(status,body={}){
      res.writeHead(status,{'content-type':'application/json'});
      res.end(JSON.stringify(body));
    }
    const {pathname,searchParams}=new URL(req.url,'https://kubernetes.default.svc');
    const jobs='/apis/batch/v1/namespaces/sphinx-attempts-dev/jobs';
    const core='/api/v1/namespaces/sphinx-attempts-dev';
    if(pathname===jobs&&req.method==='POST'){
      assert.equal(input.kind,'Job');
      assert.equal(input.spec.template.spec.runtimeClassName,'gvisor');
      assert.equal(input.spec.template.spec.automountServiceAccountToken,false);
      assert.equal(input.spec.template.spec.containers.length,3);
      if(job)return reply(409);
      assert.ok(!cleaned);
      job=input;job.metadata.uid=randomUUID();
      metrics.job++;
      return reply(201,job);
    }
    if(req.method==='GET'&&pathname.startsWith(jobs+'/')){
      if(!job)return reply(404);
      assert.equal(pathname,jobs+'/'+job.metadata.name);
      return reply(200,job);
    }
    if(req.method==='POST'&&pathname===core+'/secrets'){
      if(active)return reply(409);
      assert.equal(input.metadata.ownerReferences[0].uid,job.metadata.uid);
      assert.ok(input.immutable);
      for(const c of job.spec.template.spec.containers){
        const env={};
        for(const variable of c.env){
          const ref=variable.valueFrom;
          if(!ref)env[variable.name]=variable.value;
          else if(ref.fieldRef){
            assert.equal(ref.fieldRef.fieldPath,'metadata.uid');
            env[variable.name]=uid;
          }else{
            assert.equal(c.name,'sidecar');
            assert.equal(ref.secretKeyRef.name,input.metadata.name);
            env[variable.name]=input.stringData[ref.secretKeyRef.key];
          }
        }
        if(c.name==='runner')assert.deepEqual(Object.keys(env),['WORKSPACE_PROVIDER']);
        const root='/slots/'+c.name;
        writeFileSync(root+'/tmp',JSON.stringify(env), {mode:c.name==='gateway'?0o444:0o400});
        renameSync(root+'/tmp',root+'/ready.json');
      }
      active=true;
      metrics.assigned++;
      // Allow time to assert that an unready Pod cannot issue connection tickets.
      void delay(2500).then(()=>{enabled=true});
      return reply(201);
    }
    if(req.method==='GET'&&pathname===core+'/pods'){
      if(!active)return reply(200,{items:[]});
      const {labels}=job.metadata;
      assert.equal(searchParams.get('labelSelector'),'sphinx.run/launch='+labels['sphinx.run/launch']);
      const status={phase:'Running',podIP,
        conditions:[{type:'PodScheduled',status:'True'},{type:'Ready',status:enabled?'True':'False'}],
        containerStatuses:job.spec.template.spec.containers.map(({name})=>({name,ready:enabled,state:{running:{}}}))};
      return reply(200,{items:[{metadata:{labels,uid,name:job.metadata.name+'-test',
        ownerReferences:[{kind:'Job',controller:true,uid:job.metadata.uid}]},status}]});
    }
    if(req.method==='DELETE'&&job&&pathname===jobs+'/'+job.metadata.name){
      assert.ok(Number(req.headers['content-length'])>0);
      assert.equal(input.preconditions.uid,job.metadata.uid);
      assert.equal(input.propagationPolicy,'Foreground');
      active=false;
      job=null;
      cleaned=true;
      metrics.deleted++;
      return reply(202);
    }
    return reply(404);
  }
  return {respond,metrics,uid};
}
