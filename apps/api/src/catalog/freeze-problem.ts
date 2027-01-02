import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  ATTACHMENT_LIMIT,
  canRequestPublish,
  problemContentSchema,
  type ProblemContentRecord,
} from '@project-c/contracts';
import {
  authoredProblems as drafts,
  problems as p,
  problemVersions as v,
  problemFiles,
  problemUploads as uploads,
  problemSecrets,
  problemRevisions,
  type Database,
} from '@project-c/database';
import { and, eq, inArray, isNotNull, max, sql } from 'drizzle-orm';
import type { Transaction } from '../workspaces/workspace-store.js';
import { hash } from '../workspaces/workspace-policy.js';
import { checkPaths } from './material-check.js';

export function catalogEnabled(): boolean {
  return process.env.PROBLEM_CATALOG_ENABLED === 'true';
}

export async function checkedAttachments(
  db: Database | Transaction,
  ownerId: string,
  draft: ProblemContentRecord,
  requireComplete: boolean,
) {
  const items = [
    ...draft.starterFiles.map((file) => ({
      ...file,
      kind: 'starter' as const,
    })),
    ...draft.hiddenFiles,
  ];
  checkPaths(items.map((f) => f.path));
  const ids = items.flatMap((f) => (f.uploadId ? [f.uploadId] : []));
  const verified = ids.length
    ? await db
        .select()
        .from(uploads)
        .where(
          and(
            eq(uploads.ownerId, ownerId),
            inArray(uploads.id, ids),
            isNotNull(uploads.verifiedAt),
          ),
        )
    : [];
  const byId = new Map(verified.map((upload) => [upload.id, upload]));
  const files = items.flatMap((item) => {
    if (!item.uploadId && !requireComplete) return [];
    const file = item.uploadId ? byId.get(item.uploadId) : undefined;
    if (
      !file ||
      file.path !== item.path ||
      file.scope !== (item.kind === 'starter' ? 'starter' : 'hidden') ||
      file.size !== item.size
    ) {
      throw new BadRequestException(
        '등록을 완료한 본인 파일을 다시 선택해 주세요. ' + item.path,
      );
    }
    return [
      {
        uploadId: file.id,
        kind: item.kind,
        path: file.path,
        size: file.size,
        sha256: file.sha256,
        description: item.description,
      },
    ];
  });
  if (files.reduce((sum, file) => sum + file.size, 0) > ATTACHMENT_LIMIT) {
    throw new BadRequestException(
      '제공 파일과 채점 파일의 합계는 100MB까지입니다.',
    );
  }
  return files;
}

export function statementBytes(input: {
  title: string;
  request: string;
  details: Record<string, unknown>;
}): Buffer {
  const { title, request, details } = input;
  const scene = typeof details.scene === 'string' ? details.scene : '';
  const files = Array.isArray(details.attachments) ? details.attachments : [];
  const lines = [
    '# ' + title,
    '',
    '## 상황',
    '',
    scene,
    '',
    '## 요청',
    '',
    request,
    '',
  ];
  if (files.length) {
    lines.push('## 제공 자료', '');
    for (const file of files) {
      if (
        !file ||
        typeof file.path !== 'string' ||
        typeof file.description !== 'string'
      )
        throw new Error('제공 파일 정보가 올바르지 않습니다.');
      lines.push(
        '- ' + file.path + (file.description ? ' · ' + file.description : ''),
      );
    }
    lines.push('');
  }
  return Buffer.from(lines.join('\n'));
}

export function materialRoot(problemId: string, number: number): string {
  return 'practice-materials/' + problemId + '/v' + number + '/';
}

// 승인과 같은 트랜잭션에서만 실행한다. 파일 전송은 커밋 이후 작업자가 맡는다.
export async function freezeProblem(
  tx: Transaction,
  manuscriptId: string,
): Promise<void> {
  const [row] = await tx
    .select({
      owner: drafts.authorId,
      content: drafts.content,
      parent: v.problemId,
    })
    .from(drafts)
    .leftJoin(problemRevisions, eq(problemRevisions.draftId, drafts.id))
    .leftJoin(v, eq(v.id, problemRevisions.parentId))
    .where(and(eq(drafts.id, manuscriptId), eq(drafts.state, 'approved')));
  if (!row) throw new NotFoundException();
  const content = problemContentSchema.parse(row.content);
  if (
    !canRequestPublish(content) ||
    !content.timeLimitMinutes ||
    !content.difficulty
  ) {
    throw new BadRequestException('원고의 필수 항목을 다시 확인해 주세요.');
  }
  const files = await checkedAttachments(tx, row.owner, content, true);
  const problemId = row.parent ?? 'member-' + manuscriptId;
  if (!row.parent) {
    await tx
      .insert(p)
      .values({ id: problemId, source: '회원 출제', position: 100000 });
  }
  const [problem] = await tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.id, problemId), eq(p.source, '회원 출제')))
    .for('update');
  if (!problem) throw new ConflictException('원본 문제를 찾지 못했습니다.');
  const [last] = await tx
    .select({ number: max(v.number) })
    .from(v)
    .where(eq(v.problemId, problemId));
  const number = (last.number ?? 0) + 1;
  const root = materialRoot(problemId, number);
  const { title, request } = content;
  const details = {
    scene: content.scene,
    ...(content.allowedModels ? { allowedModels: content.allowedModels } : {}),
    attachments: files
      .filter((f) => f.kind === 'starter')
      .map(({ path, size, description }) => ({ path, size, description })),
    ...(content.staff ? { staff: content.staff } : {}),
  };
  const bytes = statementBytes({ title, request, details });
  const sha256 = hash(bytes);
  const [version] = await tx
    .insert(v)
    .values({
      problemId,
      number,
      manuscriptId,
      state: 'PREPARING',
      title,
      client: content.client,
      job: '공용',
      audience: '공용',
      request,
      difficulty: content.difficulty,
      durationSeconds: content.timeLimitMinutes * 60,
      details,
      rights: 'serve',
      rightsBasis: '회원이 공개 신청한 원고의 공개 항목',
      checkedAt: new Date(),
    })
    .returning({ id: v.id });
  const versionId = version.id;
  await tx.insert(problemSecrets).values({
    versionId,
    conditions: content.conditions.map(({ topic, answer, person }) => ({
      topic,
      answer,
      ...(person ? { person } : {}),
    })),
  });
  await tx.insert(problemFiles).values([
    {
      versionId,
      kind: 'statement',
      path: 'PROBLEM.md',
      name: 'PROBLEM.md',
      size: bytes.length,
      sha256,
      objectKey: root + 'objects/' + sha256,
    },
    ...files.map((file) => ({
      uploadId: file.uploadId,
      path: file.path,
      size: file.size,
      sha256: file.sha256,
      kind: file.kind,
      versionId,
      name: file.path.split('/').at(-1) ?? file.path,
      objectKey:
        (file.kind === 'starter'
          ? root
          : 'problem-grading/' + problemId + '/v' + number + '/') +
        'objects/' +
        file.sha256,
    })),
  ]);
}

export async function copyRevision(
  db: Database,
  authorId: string,
  manuscriptId: string,
) {
  return db.transaction(async (tx) => {
    const [base] = await tx
      .select({ id: v.id, content: drafts.content, problemId: p.id })
      .from(drafts)
      .innerJoin(v, eq(v.manuscriptId, drafts.id))
      .innerJoin(p, and(eq(v.problemId, p.id), eq(p.currentVersionId, v.id)))
      .where(
        and(
          eq(drafts.authorId, authorId),
          eq(drafts.id, manuscriptId),
          eq(v.state, 'PUBLISHED'),
        ),
      )
      .for('update', { of: p });
    if (!base)
      throw new NotFoundException(
        '현재 공개된 본인의 원고만 복사할 수 있습니다.',
      );
    const [open] = await tx
      .select({ id: drafts.id })
      .from(drafts)
      .innerJoin(problemRevisions, eq(problemRevisions.draftId, drafts.id))
      .innerJoin(v, eq(v.id, problemRevisions.parentId))
      .where(
        and(
          eq(drafts.authorId, authorId),
          eq(v.problemId, base.problemId),
          inArray(drafts.state, ['draft', 'returned', 'waiting']),
        ),
      );
    if (open) return open;
    const [result] = await tx
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(drafts)
      .where(eq(drafts.authorId, authorId));
    if (result.total >= 100)
      throw new ConflictException('문제는 100개까지 만들 수 있습니다.');
    const [created] = await tx
      .insert(drafts)
      .values({ authorId, content: base.content })
      .returning({ id: drafts.id });
    await tx
      .insert(problemRevisions)
      .values({ draftId: created.id, parentId: base.id });
    return created;
  });
}
