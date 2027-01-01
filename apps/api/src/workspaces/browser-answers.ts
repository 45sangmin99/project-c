import { randomUUID } from 'node:crypto';
import { protectedPath, sensitive } from '@project-c/contracts/observation';
import { type Draft, enabled, textDiff } from './workspace-evidence.js';
import type { WorkspaceEvents } from './workspace-events.js';
import {
  type BrowserAnswers,
  type WorkspaceManifest,
} from '@project-c/contracts';
import { workspaces as w } from '@project-c/database';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import {
  type Attempt,
  fail,
  hash,
  isBrowserAssessment,
  isWorking,
  required,
} from './workspace-policy.js';
import {
  backup,
  objectKey,
  sizeOf,
  type WorkspaceStorage,
} from './workspace-storage.js';
import {
  current,
  type WorkspaceStore,
  type Transaction,
} from './workspace-store.js';

type Answers = BrowserAnswers['files'];
type Storage = Pick<
  WorkspaceStorage,
  'get' | 'put' | 'checkpoint' | 'manifest'
>;

// 시험지에 정해진 파일만 초기화한다. 문항이나 정답, 채점용 파일은 백업에 넣지 않는다.
export async function prepareBrowserAnswers(
  storage: Storage,
  a: Attempt,
  store: WorkspaceStore,
): Promise<string> {
  if (
    !isBrowserAssessment(a) ||
    a.state !== 'READY' ||
    a.endedAt ||
    !a.problemVersionId
  )
    fail('NOT_READY', '시작할 수 없는 시험이에요.', 403);
  const {
    rows: [row],
  } = await store.db.execute(sql`
    select v.details->>'rastraKind' as kind,
      position('corrected.csv' in j.draft->'candidate'->>'submission') > 0 as csv
    from public.problem_versions v join rastra_jobs j on j.publication=v.id
    where v.id=${a.problemVersionId} and v.problem_id=${a.problemId}
      and v.problem_id='rastra-' || j.id::text and v.rights='serve' and v.state='PUBLISHED'
      and v.details->>'origin'='rastra' and v.details->>'rastraKind'=j.draft->>'assessment'
      and j.package->>'kind'=j.draft->>'assessment' and j.state in ('PUBLISHED','SUPERSEDED')`);
  let files: Answers;
  switch (row?.kind) {
    case 'knowledge':
      files = [{ path: 'answers.txt', text: '\n\n' }];
      break;
    case 'application':
      files = [{ path: 'report.md', text: '## 1번\n\n\n## 2번\n\n\n## 3번\n' }];
      break;
    case 'professional':
      files = [{ path: 'report.md', text: '' }];
      if (row.csv) files.push({ path: 'corrected.csv', text: '' });
      break;
    default:
      fail('ASSESSMENT_INVALID', '시험의 제출 형식을 확인할 수 없어요.', 503);
  }
  return write(storage, a, files);
}

function check(a: Attempt): string {
  if (
    !isBrowserAssessment(a) ||
    a.endedAt ||
    !a.startedAt ||
    !a.deadlineAt ||
    !isWorking(a)
  )
    fail('NOT_RUNNING', '진행 중인 브라우저 시험만 열 수 있어요.', 403);
  return required(a.lastCheckpoint);
}

async function write(
  storage: Storage,
  a: Attempt,
  files: Answers,
  previous?: WorkspaceManifest,
): Promise<string> {
  const objects = new Map<string, Buffer>();
  const manifest = {
    files: files.map(({ path, text }) => {
      if (protectedPath(path) || sensitive(text))
        fail('INPUT', '인증 정보와 개인정보를 지운 후 저장해 주세요.', 400);
      const bytes = Buffer.from(text);
      const sha256 = hash(bytes);
      objects.set(sha256, bytes);
      return { path, size: bytes.length, sha256 };
    }),
  };
  if (sizeOf(manifest) > a.submissionLimit)
    fail('OVERSIZE', '제출 허용 크기를 초과했어요.', 413);
  for (const file of previous?.files ?? []) objects.delete(file.sha256);
  await Promise.all(
    [...objects].map(([digest, body]) =>
      storage.put(objectKey(backup(a.id), digest), body),
    ),
  );
  return storage.checkpoint(a, manifest);
}

export async function readBrowserAnswers(
  store: WorkspaceStore,
  storage: Storage,
  userId: string,
  id: string,
): Promise<BrowserAnswers> {
  const a = await store.owned(userId, id);
  const checkpoint = check(a);
  const list = await storage.manifest(checkpoint);
  const files = await Promise.all(
    list.files.map(async (file) => {
      const bytes = await storage.get(objectKey(backup(a.id), file.sha256));
      if (hash(bytes) !== file.sha256)
        fail('INTEGRITY', '답안 파일을 확인할 수 없어요.', 503);
      return { path: file.path, text: bytes.toString('utf8') };
    }),
  );
  return { files, revision: hash(checkpoint) };
}

function conflict(): never {
  fail(
    'ANSWER_CONFLICT',
    '다른 화면에서 답안이 변경됐어요. 새로고침한 뒤 확인해 주세요.',
  );
}

export async function saveBrowserAnswers(
  store: WorkspaceStore,
  storage: Storage,
  userId: string,
  id: string,
  input: BrowserAnswers,
  events?: WorkspaceEvents,
): Promise<BrowserAnswers> {
  const a = await store.owned(userId, id);
  const checkpoint = check(a);
  const previous = await storage.manifest(checkpoint);
  const { files } = input;
  if (
    files.length !== previous.files.length ||
    files.some((file, i) => file.path !== previous.files[i].path)
  )
    fail('INPUT', '지정된 답안만 저장할 수 있어요.', 400);
  if (
    files[0].path === 'answers.txt' &&
    !/^[1-4]?\n[1-4]?\n[1-4]?$/.test(files[0].text)
  )
    fail('INPUT', '객관식 답안을 확인해 주세요.', 400);
  // 먼저 저장한 요청의 응답만 유실됐으면 같은 답안을 다시 올리지 않는다.
  if (files.every(({ text }, i) => hash(text) === previous.files[i].sha256))
    return { files, revision: hash(checkpoint) };
  if (input.revision !== hash(checkpoint)) conflict();
  const next = await write(storage, a, files, previous);
  // 외부 저장이 끝난 시점에도 본인·버전·마감을 다시 확인한다. 다른 탭의 저장이나 제출이 먼저 끝나면 중단한다.
  const drafts: Draft[] = [];
  if (enabled(a)) {
    for (const [i, file] of files.entries()) {
      const before = previous.files[i];
      const afterSha256 = hash(file.text);
      if (before.sha256 === afterSha256) continue;
      const content = {
        path: file.path,
        beforeSha256: before.sha256,
        afterSha256,
      };
      const bytes = await storage.get(objectKey(backup(a.id), before.sha256));
      if (hash(bytes) !== before.sha256)
        fail('INTEGRITY', '이전 답안의 해시가 달라졌습니다.', 503);
      const prior = bytes.toString('utf8');
      const saveId = randomUUID();
      const parent = drafts.length;
      drafts.push({
        type: 'web.file.write',
        source: 'web',
        actor: 'USER',
        saveId,
        content,
      });
      drafts.push({
        type: 'file.modify',
        source: 'file',
        actor: 'USER',
        saveId,
        fileChangeId: randomUUID(),
        parent,
        content: {
          ...content,
          size: Buffer.byteLength(file.text),
          previousSize: before.size,
          binary: false,
          ...(!sensitive(prior) ? { diff: textDiff(prior, file.text) } : {}),
        },
        ...(sensitive(prior) ? { omittedReason: 'sensitive' } : {}),
      });
    }
  }
  const advance = async (db: Transaction | WorkspaceStore['db']) => {
    const [saved] = await db
      .update(w)
      .set({
        previousCheckpoint: checkpoint,
        lastCheckpoint: next,
        lastValid: next,
        lastValidAt: new Date(),
      })
      .where(
        and(
          current(a),
          eq(w.lastCheckpoint, checkpoint),
          isNull(w.endedAt),
          isNull(w.pausedAt),
          gt(w.deadlineAt, sql`now()`),
        ),
      )
      .returning({ id: w.id });
    if (!saved) conflict();
  };
  if (enabled(a)) {
    if (!events) fail('UNAVAILABLE', '답안 기록을 저장할 수 없습니다.', 503);
    await store.db.transaction(async (tx) => {
      await advance(tx);
      await events.recordSaves(tx, a, drafts);
    });
  } else await advance(store.db);
  return { files, revision: hash(next) };
}
