import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Stills } from '@project-c/contracts';
import {
  type Database,
  proctoringPhotos,
  proctoringSegments,
  proctoringSessions,
} from '@project-c/database';
import { and, desc, eq, isNotNull, lte, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { areFilesClosed, checkFilesOpen } from '../session-files.js';
import { isNotExpired } from '../session-state.js';

/** 장면의 정지 화면에 쓸 파일을 찾는다. 이미지를 따로 만들지 않고 브라우저가 영상의 그 순간을 보여 준다. */
@Injectable()
export class StillsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** 같은 초대로 여러 번 시작했으면 현황판과 같이 마지막 것에서 찾는다. 폐기했으면 410으로 알린다. */
  async findStills(inviteToken: string, at: Date): Promise<Stills> {
    const [session] = await this.db
      .select({ id: proctoringSessions.id, areFilesClosed })
      .from(proctoringSessions)
      .where(
        and(
          eq(proctoringSessions.inviteToken, inviteToken),
          isNotNull(proctoringSessions.startedAt),
          isNotExpired,
        ),
      )
      .orderBy(desc(proctoringSessions.startedAt))
      .limit(1);
    if (!session) {
      throw new NotFoundException();
    }
    checkFilesOpen(session);
    const [segments, [face]] = await Promise.all([
      this.findSegments(session.id, at),
      this.db
        .select({ id: proctoringPhotos.id })
        .from(proctoringPhotos)
        .where(
          and(
            eq(proctoringPhotos.sessionId, session.id),
            eq(proctoringPhotos.kind, 'face'),
            isNotNull(proctoringPhotos.uploadedAt),
          ),
        )
        .orderBy(desc(proctoringPhotos.createdAt))
        .limit(1),
    ]);
    return {
      sessionId: session.id,
      facePhotoId: face?.id ?? null,
      segments: segments.map(({ id, channel, startedAt }) => ({
        id,
        channel,
        offsetMs: +at - +startedAt,
      })),
    };
  }

  /** 휴대폰을 바꾸면 조각이 겹칠 수 있다. 재생할 때와 같이 나중에 시작한 것을 고른다. */
  private findSegments(sessionId: string, at: Date) {
    return this.db
      .selectDistinctOn([proctoringSegments.channel], {
        id: proctoringSegments.id,
        channel: proctoringSegments.channel,
        startedAt: proctoringSegments.startedAt,
      })
      .from(proctoringSegments)
      .where(
        and(
          eq(proctoringSegments.sessionId, sessionId),
          isNotNull(proctoringSegments.uploadedAt),
          lte(proctoringSegments.startedAt, at),
          sql`${proctoringSegments.startedAt} + make_interval(secs => ${proctoringSegments.durationMs} / 1000.0) > ${at.toISOString()}::timestamptz`,
        ),
      )
      .orderBy(proctoringSegments.channel, desc(proctoringSegments.startedAt));
  }
}
