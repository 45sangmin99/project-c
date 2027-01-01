import {
  assertPublishable,
  generatedFiles,
  recordPublished,
  stageGenerated,
} from './generated-publication.js';
import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  practiceMaterials,
  type Publication,
  workspaceManifest,
} from '@project-c/contracts';
import {
  type Database,
  problems as p,
  problemVersions as v,
  problemFiles as f,
  authoredProblems as drafts,
  problemPublicationActions as actions,
} from '@project-c/database';
import { and, asc, eq, isNull, lt, or, sql, gt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DATABASE } from '../database/database.module.js';
import { hash } from '../workspaces/workspace-policy.js';
import { WorkspaceStorage } from '../workspaces/workspace-storage.js';
import { materialRoot, statementBytes } from './freeze-problem.js';
import {
  bundledMaterial,
  stagePracticeMaterials,
} from './practice-materials.js';
import { imageMaterial } from './material-bundle.js';
import { stagingKey } from './problem-uploads.js';

class MaterialFailure extends Error {}

// 순차 배포 중에는 구버전 작업자도 같은 대기열을 읽는다. 그 이미지에 없는
// 편집본은 선점하지 않고, 지문을 가진 작업자가 처리할 수 있도록 남겨 둔다.
const supportedMaterial = or(
  sql`${v.details}->>'origin' is distinct from 'sphinx-brief'`,
  ...practiceMaterials.map(({ id, number }) =>
    and(eq(v.problemId, id), eq(v.number, number)),
  ),
);

@Injectable()
export class PublicationWorker
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private nextGenerationCheck = 0;
  private checkedMaterials = false;
  private timer?: NodeJS.Timeout;
  private active?: Promise<void>;
  private readonly logger = new Logger(PublicationWorker.name);
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: WorkspaceStorage,
  ) {}
  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      if (!this.active) {
        this.active = this.publishNext()
          .catch(() =>
            this.logger.error('출제 자료 준비 작업을 확인해 주세요.'),
          )
          .finally(() => {
            this.active = undefined;
          });
      }
    }, 2500);
    this.timer.unref();
  }
  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.active;
  }

  async status(
    manuscriptId: string,
    authorId?: string,
  ): Promise<{ publication: Publication | null }> {
    const current = alias(v, 'current');
    const [row] = await this.db
      .select({
        problemId: v.problemId,
        number: v.number,
        state: v.state,
        failure: v.failure,
        current: sql<boolean>`coalesce(${v.id}=${p.currentVersionId},false)`,
        currentNumber: current.number,
      })
      .from(v)
      .innerJoin(p, eq(p.id, v.problemId))
      .innerJoin(drafts, eq(drafts.id, v.manuscriptId))
      .leftJoin(current, eq(current.id, p.currentVersionId))
      .where(
        and(
          eq(v.manuscriptId, manuscriptId),
          authorId ? eq(drafts.authorId, authorId) : undefined,
        ),
      );
    return { publication: row ?? null };
  }

  async retry(manuscriptId: string, actorId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [queued] = await tx
        .update(v)
        .set({
          state: 'PREPARING',
          failure: null,
          lease: null,
          leaseUntil: null,
        })
        .where(and(eq(v.manuscriptId, manuscriptId), eq(v.state, 'FAILED')))
        .returning({ id: v.id });
      if (!queued)
        throw new ConflictException(
          '자료 준비에 실패한 판만 다시 시도할 수 있습니다.',
        );
      await tx
        .insert(actions)
        .values({ actorId, action: 'retry', versionId: queued.id });
    });
  }

  async restore(
    manuscriptId: string,
    actorId: string,
    expected: number,
  ): Promise<void> {
    const [target] = await this.db
      .select()
      .from(v)
      .where(and(eq(v.manuscriptId, manuscriptId), eq(v.state, 'PUBLISHED')));
    if (!target?.materialsKey || target.number === expected)
      throw new ConflictException('검증이 끝난 다른 공개판을 선택해 주세요.');
    const files = await this.db
      .select()
      .from(f)
      .where(eq(f.versionId, target.id))
      .orderBy(asc(f.path));
    const visible = files.filter(
      (file) => file.kind === 'starter' || file.kind === 'statement',
    );
    try {
      const manifest = await this.storage.manifest(target.materialsKey);
      if (
        !visible.some(
          (file) => file.path === 'PROBLEM.md' && file.kind === 'statement',
        ) ||
        JSON.stringify(manifest.files) !==
          JSON.stringify(
            visible.map(({ path, size, sha256 }) => ({ path, size, sha256 })),
          )
      )
        throw new MaterialFailure();
      for (const file of files)
        await this.storage.verify(file.objectKey, file.sha256, file.size);
    } catch {
      throw new ConflictException(
        '해당 판의 자료를 검증하지 못했습니다. 현재 공개판을 유지합니다.',
      );
    }
    await this.db.transaction(async (tx) => {
      const [problem] = await tx
        .select({ id: p.id, previous: p.currentVersionId })
        .from(p)
        .innerJoin(v, eq(v.id, p.currentVersionId))
        .where(
          and(
            eq(p.id, target.problemId),
            eq(p.listed, true),
            eq(v.number, expected),
          ),
        )
        .for('update', { of: p });
      if (!problem?.previous)
        throw new ConflictException(
          '현재 공개판이 바뀌었습니다. 다시 확인해 주세요.',
        );
      await tx
        .update(p)
        .set({ currentVersionId: target.id })
        .where(
          and(eq(p.id, problem.id), eq(p.currentVersionId, problem.previous)),
        );
      await tx.insert(actions).values({
        actorId,
        action: 'restore',
        versionId: target.id,
        previousId: problem.previous,
      });
    });
  }

  async publishNext(): Promise<void> {
    const lease = randomUUID();
    const check =
      !this.checkedMaterials &&
      process.env.WORKSPACE_ENVIRONMENT === 'dev' &&
      process.env.WORKSPACES_ENABLED === 'true';
    const version = await this.db.transaction(async (tx) => {
      if (check) await stagePracticeMaterials(tx);
      const [candidate] = await tx
        .select({ id: v.id })
        .from(v)
        .where(
          and(
            eq(v.state, 'PREPARING'),
            supportedMaterial,
            or(isNull(v.leaseUntil), lt(v.leaseUntil, new Date())),
          ),
        )
        .orderBy(asc(v.createdAt))
        .limit(1)
        .for('update', { skipLocked: true });
      if (!candidate) return;
      const [claimed] = await tx
        .update(v)
        .set({ lease, leaseUntil: new Date(Date.now() + 300000) })
        .where(eq(v.id, candidate.id))
        .returning();
      return claimed;
    });
    if (check) this.checkedMaterials = true;
    if (!version) {
      if (Date.now() >= this.nextGenerationCheck) {
        this.nextGenerationCheck = Date.now() + 8000;
        await stageGenerated(this.db);
      }
      return;
    }
    const mine = and(
      eq(v.id, version.id),
      eq(v.lease, lease),
      eq(v.state, 'PREPARING'),
    );
    try {
      const key = await this.prepare(version);
      await this.db.transaction(async (tx) => {
        const [problem] = await tx
          .select({ current: p.currentVersionId, listed: p.listed })
          .from(p)
          .where(eq(p.id, version.problemId))
          .for('update');
        if (!problem) throw new NotFoundException();
        if (
          bundledMaterial(version) &&
          (!problem.listed || problem.current !== version.details.previousId)
        )
          throw new MaterialFailure('기준 공개판이 변경되었습니다.');
        const generated =
          version.problemId.startsWith('rastra-') &&
          version.details.origin === 'rastra';
        if (generated) await assertPublishable(tx, version.id);
        const [saved] = await tx
          .update(v)
          .set({
            materialsKey: key,
            state: 'PUBLISHED',
            publishedAt: new Date(),
            lease: null,
            leaseUntil: null,
            failure: null,
          })
          .where(mine)
          .returning({ id: v.id });
        if (!saved) return;
        const [newer] = await tx
          .select({ number: v.number })
          .from(v)
          .where(
            and(
              eq(v.problemId, version.problemId),
              eq(v.state, 'PUBLISHED'),
              gt(v.number, version.number),
            ),
          )
          .limit(1);
        if (!newer) {
          await tx
            .update(p)
            .set({ currentVersionId: saved.id, listed: true })
            .where(eq(p.id, version.problemId));
          if (generated) await recordPublished(tx, version.id);
        }
      });
    } catch (error) {
      const failure =
        error instanceof MaterialFailure
          ? error.message
          : '자료 목록을 확인하지 못했습니다. 저장소 상태를 확인하고 다시 시도해 주세요.';
      await this.db
        .update(v)
        .set({ state: 'FAILED', lease: null, leaseUntil: null, failure })
        .where(mine);
    }
  }

  private async prepare(version: typeof v.$inferSelect): Promise<string> {
    const files = await this.db
      .select()
      .from(f)
      .where(eq(f.versionId, version.id))
      .orderBy(asc(f.path));
    if (
      files.filter(
        (file) => file.kind === 'statement' && file.path === 'PROBLEM.md',
      ).length !== 1
    ) {
      throw new MaterialFailure('PROBLEM.md가 누락됐습니다.');
    }
    const root = materialRoot(version.problemId, version.number);
    const bundle = bundledMaterial(version);
    if (bundle) {
      const image = imageMaterial(bundle);
      const [file] = files;
      if (
        files.length !== 1 ||
        file.uploadId ||
        file.sha256 !== image.sha256 ||
        file.size !== image.bytes.length ||
        file.objectKey !== root + 'objects/' + image.sha256
      )
        throw new MaterialFailure(
          '응시 이미지의 지문과 등록한 자료가 일치하지 않습니다.',
        );
      return image.key;
    }
    const visible = files.filter(
      (file) => file.kind === 'starter' || file.kind === 'statement',
    );
    const manifest = workspaceManifest.parse({
      files: visible.map(({ path, size, sha256 }) => ({ path, size, sha256 })),
    });
    const generated =
      version.problemId.startsWith('rastra-') &&
      version.details.origin === 'rastra'
        ? await generatedFiles(this.db, version.id)
        : null;
    for (const file of files) {
      try {
        if (file.uploadId) {
          await this.storage.copyAttachment(
            stagingKey(file.uploadId),
            file.objectKey,
            file.sha256,
            file.size,
          );
        } else {
          const source =
            generated && file.kind !== 'statement'
              ? generated.get(file.path)
              : statementBytes(version);
          if (!source) throw new Error('MISSING_FILE');
          if (source.length !== file.size || hash(source) !== file.sha256)
            throw new Error('source');
          await this.storage.put(file.objectKey, source);
        }
        const digest = createHash('sha256');
        let size = 0;
        for await (const chunk of await this.storage.objectStream(
          file.objectKey,
        )) {
          if (!Buffer.isBuffer(chunk) || (size += chunk.length) > file.size)
            throw new Error('size');
          digest.update(chunk);
        }
        if (size !== file.size || digest.digest('hex') !== file.sha256)
          throw new Error('stored');
      } catch {
        throw new MaterialFailure(
          file.path +
            ' 파일이 없거나 크기·체크섬이 일치하지 않습니다. 저장소와 원본을 확인해 주세요.',
        );
      }
    }
    const key = root + 'manifest.json';
    await this.storage.put(key, Buffer.from(JSON.stringify(manifest)));
    const actual = await this.storage.manifest(key);
    if (JSON.stringify(actual) !== JSON.stringify(manifest))
      throw new MaterialFailure('자료 목록 검증에 실패했습니다.');
    return key;
  }
}
