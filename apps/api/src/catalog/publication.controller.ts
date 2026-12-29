import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  UseGuards,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import {
  type Database,
  authoredProblems as drafts,
  problemUploads as files,
} from '@project-c/database';
import { problemContentSchema } from '@project-c/contracts';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { WorkspaceStorage } from '../workspaces/workspace-storage.js';
import { stagingKey } from './problem-uploads.js';
import { z } from 'zod';
import { AdminGuard } from '../admin/admin.guard.js';
import { DATABASE } from '../database/database.module.js';
import type { CurrentUser } from '../identity/access-token.js';
import { User, UserGuard } from '../identity/user.guard.js';
import { copyRevision } from './freeze-problem.js';
import { PublicationWorker } from './publication-worker.js';

const uuid = z.uuid();

@Controller('publications')
@UseGuards(UserGuard)
export class PublicationController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly worker: PublicationWorker,
    private readonly storage: WorkspaceStorage,
  ) {}
  @Get(':id/files/:upload')
  @UseGuards(AdminGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  async attachment(
    @Param('id', { schema: uuid }) id: string,
    @Param('upload', { schema: uuid }) upload: string,
  ) {
    const [record] = await this.db
      .select({
        draft: drafts.content,
        path: files.path,
        sha256: files.sha256,
        size: files.size,
      })
      .from(drafts)
      .innerJoin(
        files,
        and(
          eq(files.ownerId, drafts.authorId),
          eq(files.id, upload),
          isNotNull(files.verifiedAt),
        ),
      )
      .where(
        and(eq(drafts.id, id), inArray(drafts.state, ['waiting', 'approved'])),
      );
    if (!record) throw new NotFoundException();
    const content = problemContentSchema.parse(record.draft);
    if (
      ![...content.starterFiles, ...content.hiddenFiles].some(
        (f) => f.uploadId === upload && f.path === record.path,
      )
    )
      throw new NotFoundException();
    await this.storage.verify(stagingKey(upload), record.sha256, record.size);
    const data = await this.storage.objectStream(stagingKey(upload));
    const filename = encodeURIComponent(
      record.path.split('/').at(-1) ?? 'file',
    ).replaceAll("'", '%27');
    return new StreamableFile(data, {
      length: record.size,
      type: 'application/octet-stream',
      disposition: "attachment; filename*=UTF-8''" + filename,
    });
  }
  @Get(':id')
  status(@Param('id', { schema: uuid }) id: string, @User() user: CurrentUser) {
    return this.worker.status(id, user.id);
  }
  @Post(':id/revision')
  copy(@Param('id', { schema: uuid }) id: string, @User() user: CurrentUser) {
    return copyRevision(this.db, user.id, id);
  }
  @Get(':id/admin')
  @UseGuards(AdminGuard)
  inspect(@Param('id', { schema: uuid }) id: string) {
    return this.worker.status(id);
  }
  @Post(':id/retry')
  @UseGuards(AdminGuard)
  @HttpCode(202)
  async retry(
    @Param('id', { schema: uuid }) id: string,
    @User() user: CurrentUser,
  ) {
    await this.worker.retry(id, user.id);
    return this.worker.status(id);
  }
  @Post(':id/restore')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async restore(
    @Param('id', { schema: uuid }) id: string,
    @User() user: CurrentUser,
    @Body({ schema: z.strictObject({ currentNumber: z.int().positive() }) })
    body: { currentNumber: number },
  ) {
    await this.worker.restore(id, user.id, body.currentNumber);
    return this.worker.status(id);
  }
}
