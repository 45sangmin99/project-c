// 원문 보관 근거를 확인한 운영자가 비공개 JSON 한 건을 입력한다. 외부 URL을 내려받지 않는다.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { workspaceManifest, workspaceProblem } from '@project-c/contracts';
import pg from 'pg';
import { z } from 'zod';

const decision = z.object({
  id: workspaceProblem,
  expectedVersionId: z.uuid(),
  sourceUrl: z.url({ protocol: /^https$/ }),
  basis: z.string().trim().min(1).max(2000),
  checkedAt: z.iso.datetime({offset:true}).refine(value=>Date.parse(value)<=Date.now()),
});
const reviewed = z.union([
  decision.extend({rights:z.literal('refused')}).strict(),
  decision.extend({
    rights:z.enum(['storage','serve']),
    original:z.string().refine(s=>s.trim().length>0&&!s.includes('\x00')),
  }).strict(),
]);

const digest = bytes=>createHash('sha256').update(bytes).digest('hex');
async function prepare(base, number, statement) {
  // 현재 이관 대상 중 실습 가능한 기출은 지문 한 개가 전부다.
  // 다른 자료를 가진 문제는 기존 파일을 빠뜨리지 않도록 별도 이관 전까지 중단한다.
  if (!base.materials_key) return null;
  assert.equal(base.only_statement,true);
  const Bucket=z.string().min(1).parse(process.env.WORKSPACE_PRIVATE_BUCKET);
  const s3=new S3Client({region:process.env.AWS_REGION??'ap-northeast-2',forcePathStyle:Boolean(process.env.AWS_ENDPOINT_URL_S3)});
  const root=`practice-materials/${base.problem_id}/v${number}-${randomUUID()}/`;
  async function write(key,bytes){
    const Key=root+key;
    await s3.send(new PutObjectCommand({Bucket,Key,Body:bytes,IfNoneMatch:'*',ChecksumSHA256:Buffer.from(digest(bytes),'hex').toString('base64')}));
    const output=await s3.send(new GetObjectCommand({Bucket,Key,ChecksumMode:'ENABLED'}));
    const actual=Buffer.from(await output.Body.transformToByteArray());
    assert.ok(actual.equals(bytes),'원본과 재조회한 파일이 다릅니다.');
    return Key;
  }
  try{
    const bytes=Buffer.from(statement??('# '+base.title+'\n\n'+base.request+'\n'));
    const file={path:'PROBLEM.md',size:bytes.length,sha256:digest(bytes)};
    const data=workspaceManifest.parse({files:[file]});
    assert.ok(file.size<=Math.min(base.submission_limit,104857600));
    const object=await write('objects/'+file.sha256,bytes);
    const key=await write('manifest.json',Buffer.from(JSON.stringify(data)));
    return {key,object,file};
  }finally{s3.destroy()}
}

export async function recordSource(db, input) {
  const review=reviewed.parse(input);
  const {rows:[base]}=await db.query(`select v.*,
    (select count(*)=1 and bool_and(kind='statement' and path='PROBLEM.md') from problem_files where version_id=v.id) as only_statement
    from problems p join problem_versions v on v.id=p.current_version_id and v.problem_id=p.id
    where p.id=$1 and v.id=$2 and v.source_url=$3 and v.manuscript_id is null
      and v.state='PUBLISHED' and v.rights <> 'serve'`,[review.id,review.expectedVersionId,review.sourceUrl]);
  if(!base)throw new Error('외부 출처와 현재 버전, 기존 제공 권한을 확인하세요.');
  const details={...base.details};
  delete details.sections;
  delete details.statement;
  if(review.rights==='serve')details.statement=review.original;
  const number=base.number+1;
  const prepared=await prepare(base,number,details.statement);
  await db.query('BEGIN');
  try {
    await db.query("set local lock_timeout='4s'");
    const current=await db.query('select id from problems where id=$1 and current_version_id=$2 for update',[review.id,base.id]);
    assert.equal(current.rowCount,1,'문제의 현재 버전이 바뀌었습니다.');
    const {rows:[version]}=await db.query(`insert into problem_versions(
      problem_id,number,state,title,client,job,audience,difficulty,request,duration_seconds,submission_limit,
      details,source_url,rights,rights_basis,checked_at,materials_key,published_at
    ) select problem_id,$2,'PUBLISHED',title,client,job,audience,difficulty,request,duration_seconds,submission_limit,
      $3,source_url,$4,$5,$6,$7,now() from problem_versions where id=$1 returning id`,
      [base.id,number,details,review.rights,review.basis,review.checkedAt,prepared?.key??null]);
    if(review.rights==='storage'){
      await db.query('insert into problem_version_secrets(version_id,original) values ($1,$2)',[version.id,review.original]);
    }
    if(prepared){
      const {file,object}=prepared;
      await db.query(`insert into problem_files(version_id,path,name,kind,size,sha256,object_key)
        values ($1,'PROBLEM.md','PROBLEM.md','statement',$2,$3,$4)`,[version.id,file.size,file.sha256,object]);
    }
    await db.query('update problems set current_version_id=$1 where id=$2 and current_version_id=$3',[version.id,review.id,base.id]);
    await db.query('COMMIT');
    return {id:review.id,versionId:version.id,number,rights:review.rights};
  }catch(error){await db.query('ROLLBACK');throw error}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});
  try{
    const input=JSON.parse(await readFile(process.argv[2],'utf8'));
    await db.connect();
    console.log(JSON.stringify(await recordSource(db,input)));
  }catch{
    // 원문이 들어간 검증 오류와 쿼리 인자를 로그에 남기지 않는다.
    console.error('등록에 실패했습니다. 입력 파일, 출처 근거, 현재 버전과 저장소 권한을 확인하세요.');
    process.exitCode=1;
  }finally{await db.end()}
}
