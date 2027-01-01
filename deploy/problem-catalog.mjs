// Node 24. 로컬에서 분류와 기본 정보만 내보내고, 적용하는 서버에서 기존 S3를 검증한다.
// node deploy/problem-catalog.mjs export /private/catalog.json
// node deploy/problem-catalog.mjs apply /private/catalog.json
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { publicSummary, workspaceManifest } from '@project-c/contracts';
import { z } from 'zod';

const projection = publicSummary.omit({
  versionId:true,number:true,workspace:true,averageRating:true,ratingCount:true,
}).extend({
  listed:z.boolean(),explicitTime:z.boolean(),settings:z.record(z.string(),z.unknown()),
  sections:z.array(z.object({title:z.string(),items:z.array(z.string()),intro:z.string().optional()})).optional(),
}).strict();
const schema=z.array(projection).length(94);
const checksum=data=>createHash('sha256').update(data).digest('hex');

async function fromWeb(){
  const { practiceReviews }=await import('../apps/web/src/lib/practice-review.ts');
  const load=async path=>JSON.parse(await readFile(new URL('../apps/web/public/problems/'+path,import.meta.url),'utf8'));
  const ids=await load('index.json');
  const result=[];
  for(const id of ids){
    const {audience,basis:source}=practiceReviews.get(id);
    const m=await load(id+'/manifest.json');
    const own=source==='Sphinx 자체 실습';
    const {title,client,job,request,difficulty=null,sourceUrl,keywords=[],implementation,deliverables,submissionLinks,acceptFiles}=m;
    result.push({id,title,client,job,source,audience,request,difficulty,sourceUrl,keywords,
      listed:source==='기업 공개 과제'&&Boolean(m.originalMarkdown||sourceUrl==='https://toss.im/career/designer-challenge-2026'),
      timeLimitMinutes:m.timeLimitMinutes??60,explicitTime:m.timeLimitMinutes!==undefined,
      settings:{implementation,deliverables,submissionLinks,acceptFiles},
      hasFollowUp:own&&Boolean(m.questions?.length),sections:own?m.sections:undefined,
    });
  }
  return result;
}
function validate(input){
  const rows=schema.parse(input);
  assert.equal(new Set(rows.map(r=>r.id)).size,94);
  assert.equal(rows.filter(r=>r.listed).length,11);
  assert.equal(rows.filter(r=>r.explicitTime).length,7);
  assert.ok(rows.every(r=>r.explicitTime||r.timeLimitMinutes===60));
  assert.ok(rows.every(r=>(r.source==='Sphinx 자체 실습')===(r.sourceUrl===null)&&(!r.sections||r.source==='Sphinx 자체 실습')&&r.source!=='회원 출제'));
  assert.ok(rows.some(r=>r.id==='musinsa'&&r.timeLimitMinutes===180&&r.listed));
  return rows;
}

async function existingMaterials(){
  const { S3Client,GetObjectCommand }=await import('@aws-sdk/client-s3');
  const config=JSON.parse(process.env.WORKSPACE_PROBLEMS??'{}').musinsa;
  assert.equal(config?.durationSeconds,10800);
  const {materialsKey:key,submissionLimit=104857600}=config;
  assert.match(key,/^practice-materials\/musinsa\/[a-zA-Z0-9_-]+\/manifest\.json$/);
  const s3=new S3Client({region:process.env.AWS_REGION??'ap-northeast-2',forcePathStyle:Boolean(process.env.AWS_ENDPOINT_URL_S3)});
  async function get(Key){
    const result=await s3.send(new GetObjectCommand({Bucket:process.env.WORKSPACE_PRIVATE_BUCKET,Key,ChecksumMode:'ENABLED'}));
    return Buffer.from(await result.Body.transformToByteArray());
  }
  try{
    const {files}=workspaceManifest.parse(JSON.parse((await get(key)).toString()));
    assert.equal(files.filter(f=>f.path==='PROBLEM.md').length,1);
    const verified=[];
    for(const f of files){
      const objectKey=key.slice(0,-'manifest.json'.length)+'objects/'+f.sha256;
      const bytes=await get(objectKey);
      assert.equal(bytes.length,f.size);
      assert.equal(checksum(bytes),f.sha256);
      verified.push({...f,objectKey});
    }
    return {key,submissionLimit,verified};
  }finally{s3.destroy();}
}

async function apply(rows){
  const {default:pg}=await import('pg');
  const material=await existingMaterials();
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});
  await db.connect();
  try{
    await db.query('BEGIN');
    await db.query("set local lock_timeout='5s'");
    await db.query('select pg_advisory_xact_lock(1429573, -1)');
    let created=0;
    for(const [position,row] of rows.entries()){
      const {id,source,title,client,job,request,difficulty,audience,sourceUrl,timeLimitMinutes,listed,keywords,hasFollowUp,sections,settings}=row;
      const own=source==='Sphinx 자체 실습';
      const legacy=id==='musinsa';
      await db.query('insert into problems(id,source,position) values ($1,$2,$3) on conflict(id) do nothing',[id,source,position]);
      const {rows:[version]}=await db.query(`insert into problem_versions(
        problem_id,number,state,title,client,job,audience,difficulty,request,duration_seconds,submission_limit,
        details,source_url,rights,rights_basis,checked_at,materials_key,published_at
      ) values($1,1,'PUBLISHED',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now(),$14,now())
      on conflict(problem_id,number) do nothing returning id`,[id,title,client,job,audience,difficulty,request,timeLimitMinutes*60,
        legacy?material.submissionLimit:104857600,{...settings,keywords,hasFollowUp,sections},sourceUrl,own?'serve':'unverified',
        own?'기존 자체 실습용 공개 지문':'외부 원문 저장·제공 미확인. 기존 등록 정보만 이관',legacy?material.key:null]);
      if(!version) continue;
      created++;
      if(legacy)for(const f of material.verified){
        await db.query(`insert into problem_files(version_id,path,name,kind,size,sha256,object_key)
          values ($1,$2,$3,$4,$5,$6,$7)`,[version.id,f.path,f.path.split('/').at(-1),f.path==='PROBLEM.md'?'statement':'starter',f.size,f.sha256,f.objectKey]);
      }
      await db.query('update problems set listed=$2,current_version_id=$3 where id=$1 and current_version_id is null',[id,listed,version.id]);
    }
    const {rows:[first]}=await db.query(`select id,duration_seconds,materials_key from problem_versions
      where problem_id='musinsa' and number=1 and state='PUBLISHED' and manuscript_id is null`);
    assert.equal(first.duration_seconds,10800);
    assert.equal(first.materials_key,material.key);
    const linked=await db.query(`update workspaces set problem_version_id=$1 where problem_id='musinsa'
      and problem_version_id is null and duration_seconds=10800 and materials_key=$2`,[first.id,material.key]);
    const {rows:[stats]}=await db.query(`select count(*)::int as registered,count(*) filter(where p.listed)::int as listed,
      count(*) filter(where v.materials_key is not null)::int as runnable,
      count(*) filter(where v.duration_seconds=3600)::int as defaults
      from problems p join problem_versions v on v.problem_id=p.id and v.number=1
      where p.id=any($1::text[]) and p.current_version_id is not null and v.manuscript_id is null`,[rows.map(r=>r.id)]);
    assert.deepEqual(stats,{registered:94,listed:11,runnable:1,defaults:87});
    await db.query('COMMIT');
    console.log(JSON.stringify({...stats,created,linked:linked.rowCount,verifiedFiles:material.verified.length}));
  }catch(error){await db.query('ROLLBACK');throw error;}
  finally{await db.end();}
}

const [, , command,file]=process.argv;
if(!file||!['export','apply'].includes(command))throw new Error('export 또는 apply와 비공개 JSON 파일 경로가 필요합니다.');
if(command==='export'){
  const contents=JSON.stringify(validate(await fromWeb()));
  await writeFile(file,contents,{mode:0o600});
  console.log(JSON.stringify({sha256:checksum(contents),size:Buffer.byteLength(contents)}));
}else await apply(validate(JSON.parse(await readFile(file,'utf8'))));
