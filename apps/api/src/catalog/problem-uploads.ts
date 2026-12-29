import {
  BadRequestException,
  ConflictException,
  Controller,
  Body,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  PayloadTooLargeException,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ATTACHMENT_LIMIT,
  UPLOAD_PART_SIZE,
  type UploadReservation,
  uploadReservation,
} from '@project-c/contracts';
import { type Database, problemUploads as uploads } from '@project-c/database';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { z } from 'zod';
import { DATABASE } from '../database/database.module.js';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { WorkspaceStorage } from '../workspaces/workspace-storage.js';
import { checkAttachment, checkUploadName } from './material-check.js';

export function stagingKey(id: string): string {
  return 'problem-intake/' + id + '/file';
}
const partKey = (id: string, index: number) =>
  'problem-intake/' + id + '/parts/' + index;
const idSchema = z.uuid();
const indexSchema = z.coerce
  .number()
  .int()
  .min(0)
  .max(Math.ceil(ATTACHMENT_LIMIT / UPLOAD_PART_SIZE) - 1);

@Controller('problem-uploads')
@UseGuards(UserGuard)
export class ProblemUploadsController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: WorkspaceStorage,
  ) {}
  @Post()
  async reserve(
    @User() user: CurrentUser,
    @Body({ schema: uploadReservation }) input: UploadReservation,
  ) {
    checkUploadName(input.path);
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(1429573,hashtext(${user.id}))`,
      );
      const [pending] = await tx
        .select({
          size: sql<number>`coalesce(sum(${uploads.size}),0)`.mapWith(Number),
          total: sql<number>`count(*)`.mapWith(Number),
        })
        .from(uploads)
        .where(
          and(
            eq(uploads.ownerId, user.id),
            gt(uploads.createdAt, new Date(Date.now() - 3600000)),
          ),
        );
      if (
        pending.size + input.size > 3 * ATTACHMENT_LIMIT ||
        pending.total >= 250
      )
        throw new PayloadTooLargeException(
          '한 시간 동안 올릴 수 있는 파일 한도에 도달했습니다.',
        );
      const [row] = await tx
        .insert(uploads)
        .values({ ...input, ownerId: user.id })
        .returning({ id: uploads.id });
      return { uploadId: row.id, path: '/api/problem-uploads/' + row.id };
    });
  }
  private async find(owner: string, id: string) {
    const [row] = await this.db
      .select()
      .from(uploads)
      .where(and(eq(uploads.ownerId, owner), eq(uploads.id, id)));
    if (!row) throw new NotFoundException();
    if (!row.verifiedAt && row.createdAt.getTime() < Date.now() - 3600000)
      throw new ConflictException(
        '파일 등록 시간이 끝났습니다. 다시 선택해 주세요.',
      );
    return row;
  }
  @Put(':id/parts/:part')
  @HttpCode(204)
  async upload(
    @User() user: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
    @Param('part', { schema: indexSchema }) part: number,
    @Req() req: Request,
  ) {
    const row = await this.find(user.id, id);
    if (row.verifiedAt)
      throw new ConflictException('확인한 파일은 바꿀 수 없습니다.');
    const length = Math.min(
      row.size - part * UPLOAD_PART_SIZE,
      UPLOAD_PART_SIZE,
    );
    if (length <= 0 || !req.is('application/octet-stream'))
      throw new BadRequestException('올바른 파일 조각이 아닙니다.');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      if (!Buffer.isBuffer(chunk) || (size += chunk.length) > length)
        throw new PayloadTooLargeException();
      chunks.push(chunk);
    }
    if (size !== length)
      throw new BadRequestException('파일 일부가 누락되었습니다.');
    await this.storage.put(partKey(id, part), Buffer.concat(chunks, length));
  }
  @Post(':id/complete')
  @HttpCode(200)
  async complete(
    @User() user: CurrentUser,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    const row = await this.find(user.id, id);
    if (!row.verifiedAt) {
      const parts = Math.ceil(row.size / UPLOAD_PART_SIZE);
      const source = new UploadSource(this.storage, id, row.size);
      const actual = await checkAttachment(row.path, source);
      if (actual !== row.sha256)
        throw new BadRequestException('파일 검증에 실패했습니다.');
      await this.storage.putParts(
        stagingKey(id),
        source.range(0, row.size),
        row.size,
        row.sha256,
      );
      await this.db
        .update(uploads)
        .set({ verifiedAt: new Date() })
        .where(
          and(
            eq(uploads.id, id),
            eq(uploads.ownerId, user.id),
            isNull(uploads.verifiedAt),
          ),
        );
      await this.storage.clearParts(id, parts).catch(() => undefined);
    }
    return { uploadId: id, size: row.size };
  }
}

// ZIP의 중앙 디렉터리와 항목을 읽을 때 같은 조각을 재사용한다. 파일 전체는 RAM에 두지 않는다.
class UploadSource {
  private readonly cached = new Map<number, Buffer>();
  constructor(
    private readonly storage: WorkspaceStorage,
    private readonly id: string,
    readonly size: number,
  ) {}

  private async read(index: number) {
    const hit = this.cached.get(index);
    if (hit) return hit;
    const part = await this.storage
      .get(partKey(this.id, index))
      .catch(() => undefined);
    if (
      !part ||
      part.length !==
        Math.min(UPLOAD_PART_SIZE, this.size - index * UPLOAD_PART_SIZE)
    ) {
      throw new BadRequestException(
        '업로드가 끝나지 않았습니다. 누락된 조각을 다시 보내 주세요.',
      );
    }
    if (this.cached.size >= 6) {
      const oldest = this.cached.keys().next().value;
      if (oldest !== undefined) this.cached.delete(oldest);
    }
    this.cached.set(index, part);
    return part;
  }

  async *range(start: number, end: number): AsyncGenerator<Buffer> {
    if (start < 0 || end < start || end > this.size)
      throw new BadRequestException('잘못된 파일 범위입니다.');
    const stop = Math.ceil(end / UPLOAD_PART_SIZE);
    for (let i = Math.floor(start / UPLOAD_PART_SIZE); i < stop; i += 3) {
      const group = await Promise.all(
        Array.from({ length: Math.min(3, stop - i) }, (_, j) =>
          this.read(i + j),
        ),
      );
      for (const [j, chunk] of group.entries()) {
        const position = (i + j) * UPLOAD_PART_SIZE;
        yield chunk.subarray(
          Math.max(0, start - position),
          Math.min(chunk.length, end - position),
        );
      }
    }
  }
}
