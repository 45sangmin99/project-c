import {
  type Database,
  problems,
  problemVersions,
  problemFiles,
  problemSecrets,
} from '@project-c/database';
import {
  problemContentSchema,
  canRequestPublish,
  workspaceManifest,
} from '@project-c/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { hash } from '../workspaces/workspace-policy.js';
import type { Transaction } from '../workspaces/workspace-store.js';
import { materialRoot, statementBytes } from './freeze-problem.js';
import { checkPaths } from './material-check.js';

const fileSchema = z.strictObject({
  path: z.string().min(1).max(120),
  kind: z.enum(['starter', 'correct', 'wrong', 'data']),
  body: z.string().min(1).max(250000),
  encoding: z.literal('base64').optional(),
  description: z.string().min(1).max(200),
});
const publicationSchema = problemContentSchema
  .omit({ starterFiles: true, hiddenFiles: true })
  .extend({
    kind: z.string().max(60),
    files: z.array(fileSchema).min(4).max(12),
  })
  .strict();
const BINARY_HEADERS = new Map([
  ['brief.pdf', Buffer.from('%PDF-')],
  ['evidence.png', Buffer.from('89504e470d0a1a0a', 'hex')],
  ['ledger.xlsx', Buffer.from('504b0304', 'hex')],
]);
const APPLICATION_FILES = ['brief.pdf', 'evidence.png'];
const PROFESSIONAL_FILES = [...APPLICATION_FILES, 'ledger.xlsx', 'events.txt'];
const TEXT_FILES = ['input.csv', 'materials.md'];

function hasExpectedFiles(kind: string, paths: Set<string>): boolean {
  if (kind === 'professional') {
    // 기존 텍스트 전문평가와 신규 4종 묶음을 별도 형식으로 유지한다.
    return (
      (paths.size === 1 && paths.has('materials.md')) ||
      (paths.size ===
        PROFESSIONAL_FILES.length + Number(paths.has('materials.md')) &&
        PROFESSIONAL_FILES.every((path) => paths.has(path)))
    );
  }
  if (kind === 'application') {
    return (
      APPLICATION_FILES.every((path) => paths.has(path)) &&
      [...paths].every(
        (path) =>
          APPLICATION_FILES.includes(path) ||
          TEXT_FILES.includes(path) ||
          path === 'events.txt',
      )
    );
  }
  return (
    paths.size > 0 && [...paths].every((path) => TEXT_FILES.includes(path))
  );
}

function decodeFile(file: z.infer<typeof fileSchema>): Buffer {
  const magic = BINARY_HEADERS.get(file.path);
  if (!magic && !file.encoding) {
    const bytes = Buffer.from(file.body);
    if (
      file.path === 'events.txt' &&
      (file.kind !== 'starter' ||
        !file.body.trim() ||
        bytes.includes(0) ||
        bytes.toString('utf8') !== file.body)
    ) {
      throw new Error('TEXT');
    }
    return bytes;
  }
  if (file.kind !== 'starter' || !magic || file.encoding !== 'base64') {
    throw new Error('ENCODING');
  }
  const bytes = Buffer.from(file.body, 'base64');
  // Node는 공백과 잘못된 패딩도 허용하므로 정규 인코딩과 파일 형식을 모두 확인한다.
  if (
    bytes.toString('base64') !== file.body ||
    bytes.length <= magic.length ||
    !bytes.subarray(0, magic.length).equals(magic)
  ) {
    throw new Error('BINARY');
  }
  return bytes;
}

export function validatePackage(raw: unknown) {
  const pkg = publicationSchema.parse(raw);
  // PROBLEM.md는 Sphinx가 생성하는 예약 경로다. 첨부 파일에서만 이 이름을 금지한다.
  checkPaths(pkg.files.map((f) => f.path));
  // 발행 계획과 실제 업로드에서 같은 원본 바이트로 크기와 체크섬을 계산한다.
  const contents = new Map<string, Buffer>();
  const files = pkg.files.map((file) => {
    const { path, kind, description } = file;
    const bytes = decodeFile(file);
    contents.set(path, bytes);
    return { path, kind, description, size: bytes.length, sha256: hash(bytes) };
  });
  const starterFiles = files.filter((f) => f.kind === 'starter');
  const hiddenFiles = files.filter((f) => f.kind !== 'starter');
  if (!hasExpectedFiles(pkg.kind, new Set(starterFiles.map((f) => f.path)))) {
    throw new Error('STARTER');
  }
  const parsed = problemContentSchema.parse({
    ...pkg,
    starterFiles,
    hiddenFiles,
  });
  if (!canRequestPublish(parsed) || !parsed.timeLimitMinutes)
    throw Error('CONTRACT');
  const correct = JSON.parse(
    pkg.files.find((f) => f.kind === 'correct')!.body,
  ) as { result?: unknown };
  const wrong = JSON.parse(pkg.files.find((f) => f.kind === 'wrong')!.body) as {
    result?: unknown;
  };
  if (
    !correct.result ||
    !wrong.result ||
    JSON.stringify(correct.result) === JSON.stringify(wrong.result)
  )
    throw Error('ANSWER');
  workspaceManifest.parse({
    files: starterFiles.map(({ path, size, sha256 }) => ({
      path,
      size,
      sha256,
    })),
  });
  return {
    pkg,
    files,
    starterFiles,
    contents,
    minutes: parsed.timeLimitMinutes,
  };
}
const current = sql`j.snapshot=(select stamp from rastra_snapshot) and not s.stopped and
 (j.manual or (s.automatic and s.publishing and j.config=s.revision and j.draft->>'kind'=any(s.validated))) and
 j.report->'duplicate'->>'status'='CLEAR' and
 (select count(*) from rastra_catalog c where c.version=any(j.versions) and c.eligible)=cardinality(j.versions)`;

// 기존 회원 출제와 별개로 검증을 마친 버전만 PREPARING으로 등록한다. S3 호출은 커밋 뒤에 한다.
export async function stageGenerated(db: Database) {
  const [exists] = (
    await db.execute(sql`select to_regclass('rastra_jobs') is not null as ok`)
  ).rows;
  if (!exists?.ok) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(3951306,46)`);
    const [job] = (
      await tx.execute(sql`select j.id,j.package,(${current}) as valid
    from rastra_jobs j cross join rastra_settings s where j.state='READY' and j.publication is null
    and not s.stopped and (select count(*) from rastra_jobs where publication is not null and updated_at>=date_trunc('day',now(),'Asia/Seoul')) < case when j.manual then 20 else s.daily_publications end
    order by j.updated_at,j.id limit 1 for update of j skip locked`)
    ).rows;
    if (!job) return;
    let data;
    try {
      if (!job.valid) throw Error('STALE');
      data = validatePackage(job.package);
    } catch {
      await tx.execute(
        sql`update rastra_jobs set state='HOLD',error=${job.valid ? 'PACKAGE' : 'STALE'} where id=${job.id}`,
      );
      return;
    }
    const { pkg, files, starterFiles, minutes } = data;
    const id = 'rastra-' + String(job.id),
      root = materialRoot(id, 1);
    const details = {
      origin: 'rastra',
      rastraKind: pkg.kind,
      keywords: ['AI 출제'],
      scene: pkg.scene,
      attachments: starterFiles.map(({ path, size, description }) => ({
        path,
        size,
        description,
      })),
    };
    const bytes = statementBytes({
      title: pkg.title,
      request: pkg.request,
      details,
    });
    await tx
      .insert(problems)
      .values({ id, source: 'Sphinx 자체 실습', position: 90000 });
    const [version] = await tx
      .insert(problemVersions)
      .values({
        problemId: id,
        number: 1,
        state: 'PREPARING',
        title: pkg.title,
        client: pkg.client,
        job: '공용',
        audience: '공용',
        difficulty: pkg.difficulty,
        request: pkg.request,
        durationSeconds: minutes * 60,
        details,
        rights: 'serve',
        rightsBasis: 'RASTRA 신규 창작 공개본',
        checkedAt: new Date(),
      })
      .returning({ id: problemVersions.id });
    await tx.insert(problemSecrets).values({
      versionId: version.id,
      conditions: pkg.conditions.map(({ topic, answer }) => ({
        topic,
        answer,
      })),
    });
    await tx.insert(problemFiles).values([
      {
        versionId: version.id,
        kind: 'statement',
        path: 'PROBLEM.md',
        name: 'PROBLEM.md',
        size: bytes.length,
        sha256: hash(bytes),
        objectKey: root + 'objects/' + hash(bytes),
      },
      ...files.map(({ kind, path, size, sha256 }) => ({
        kind,
        path,
        size,
        sha256,
        versionId: version.id,
        name: path,
        objectKey:
          (kind === 'starter' ? root : 'problem-grading/' + id + '/v1/') +
          'objects/' +
          sha256,
      })),
    ]);
    await tx.execute(
      sql`update rastra_jobs set state='PREPARING',publication=${version.id},updated_at=now() where id=${job.id}`,
    );
  });
}
export async function generatedFiles(db: Database, id: string) {
  const [row] = (
    await db.execute(
      sql`select package from rastra_jobs where publication=${id} and state='PREPARING'`,
    )
  ).rows;
  return validatePackage(row?.package).contents;
}
export async function assertPublishable(tx: Transaction, versionId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(3951306,46)`);
  const [job] = (
    await tx.execute(sql`select j.id from rastra_jobs j cross join rastra_settings s
   where j.publication=${versionId} and j.state='PREPARING' and ${current} for update of j,s`)
  ).rows;
  if (!job) throw Error('PUBLISH_BLOCKED');
}
export async function recordPublished(tx: Transaction, versionId: string) {
  // 같은 목록을 대조하고 서로 비교한 대기본만 이번 공개 뒤의 스냅샷으로 이동한다.
  await tx.execute(
    sql`update rastra_jobs set state='PUBLISHED',updated_at=now() where publication=${versionId}`,
  );
  await tx.execute(sql`update rastra_jobs set snapshot=(select stamp from rastra_snapshot)
  where state in ('READY','PREPARING','PASSED') and snapshot=(select snapshot from rastra_jobs where publication=${versionId})`);
}
