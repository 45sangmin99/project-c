import { practiceMaterials, practiceMaterial } from '@project-c/contracts';
import {
  type Database,
  problems as p,
  problemVersions as v,
  problemFiles,
} from '@project-c/database';
import { and, eq, isNull } from 'drizzle-orm';
import type { Transaction } from '../workspaces/workspace-store.js';
import { hash } from '../workspaces/workspace-policy.js';
import { materialRoot } from './freeze-problem.js';

import { materialBytes } from './material-bundle.js';
// 외부 원문과 별도로 이미 웹에 배포한 Sphinx 편집본만 사용한다.
export function bundledMaterial(
  version: Pick<typeof v.$inferSelect, 'problemId' | 'number' | 'details'>,
) {
  if (version.details.origin !== 'sphinx-brief') return;
  const material = practiceMaterial(version.problemId, version.number);
  if (!material || hash(materialBytes(material)) !== version.details.briefHash)
    throw new Error('등록한 과제 편집본과 배포판이 다릅니다.');
  return material;
}

// 공개 중인 이관판은 그대로 두고, 일반 출제와 동일하게 S3 검증 후에만 다음 판으로 교체한다.
export async function stagePracticeMaterials(db: Database | Transaction) {
  for (const material of practiceMaterials) {
    const { id, number, brief } = material;
    await db.transaction(async (tx) => {
      const [old] = await tx
        .select({ version: v })
        .from(p)
        .innerJoin(v, and(eq(p.currentVersionId, v.id), eq(p.id, v.problemId)))
        .where(
          and(
            eq(p.id, id),
            eq(p.listed, true),
            eq(p.source, '기업 공개 과제'),
            eq(v.number, number - 1),
            eq(v.state, 'PUBLISHED'),
            isNull(v.materialsKey),
            isNull(v.manuscriptId),
          ),
        )
        .for('update', { of: p });
      if (!old) return;
      const prior = old.version;
      if (
        prior.rights === 'refused' ||
        prior.rights === 'storage' ||
        prior.sourceUrl !== brief.sourceUrl ||
        prior.title !== brief.title ||
        prior.client !== brief.client ||
        prior.request !== brief.request
      )
        return;
      const bytes = materialBytes(material);
      const sha256 = hash(bytes);
      const [created] = await tx
        .insert(v)
        .values({
          problemId: id,
          number,
          state: 'PREPARING',
          title: prior.title,
          client: prior.client,
          job: prior.job,
          audience: prior.audience,
          difficulty: prior.difficulty,
          request: prior.request,
          durationSeconds: prior.durationSeconds,
          submissionLimit: prior.submissionLimit,
          rights: prior.rights,
          rightsBasis: prior.rightsBasis,
          checkedAt: prior.checkedAt,
          sourceUrl: prior.sourceUrl,
          details: {
            keywords: prior.details.keywords,
            origin: 'sphinx-brief',
            briefHash: sha256,
            previousId: prior.id,
            submissionLinks: brief.submissionLinks,
            deliverables: brief.deliverables,
            acceptFiles: brief.acceptFiles,
            hasFollowUp: false,
          },
        })
        .onConflictDoNothing()
        .returning({ id: v.id });
      if (!created) {
        // 이전 S3 게시가 실패한 동일 편집본만 다시 검증한다. 다른 출제판과 공개판은 변경하지 않는다.
        const [existing] = await tx
          .select()
          .from(v)
          .where(
            and(
              eq(v.problemId, id),
              eq(v.number, number),
              eq(v.state, 'FAILED'),
              isNull(v.manuscriptId),
              isNull(v.materialsKey),
            ),
          )
          .for('update');
        if (
          existing &&
          existing.details.previousId === prior.id &&
          existing.details.origin === 'sphinx-brief' &&
          existing.details.briefHash === sha256 &&
          existing.rights === prior.rights
        ) {
          await tx
            .update(v)
            .set({
              state: 'PREPARING',
              failure: null,
              lease: null,
              leaseUntil: null,
            })
            .where(eq(v.id, existing.id));
        }
        return;
      }
      await tx.insert(problemFiles).values({
        versionId: created.id,
        kind: 'statement',
        name: 'PROBLEM.md',
        path: 'PROBLEM.md',
        size: bytes.length,
        sha256,
        objectKey: materialRoot(id, number) + 'objects/' + sha256,
      });
    });
  }
}

export async function attemptMaterial(
  db: Database,
  attempt: { problemVersionId: string | null; problemId: string },
) {
  if (
    !attempt.problemVersionId ||
    !practiceMaterials.some((m) => m.id === attempt.problemId)
  )
    return;
  const [row] = await db
    .select({ number: v.number, problemId: v.problemId, details: v.details })
    .from(v)
    .where(
      and(
        eq(v.id, attempt.problemVersionId),
        eq(v.problemId, attempt.problemId),
        eq(v.state, 'PUBLISHED'),
      ),
    );
  if (!row) throw Error('응시 버전을 찾지 못했습니다.');
  return bundledMaterial(row);
}
