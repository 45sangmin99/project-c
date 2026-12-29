import { Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  type Database,
  examInvites,
  proctoringAccessLogs,
  proctoringSessions,
} from '@project-c/database';
import { eq, inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { z } from 'zod';
import { DATABASE } from '../../database/database.module.js';

export type AccessAction = (typeof proctoringAccessLogs.$inferInsert)['action'];

/** 담당자가 부르는 주소에 붙인다. ReviewerGuard와 RecordViewerGuard가 권한을 확인한 다음 이 이름으로 남긴다. */
export const LogAccess = Reflector.createDecorator<AccessAction>();

const MAX_ADDRESS_LENGTH = 64;

interface AccessTarget {
  readonly sessionId?: string;
  readonly inviteTokens?: readonly string[];
}

/** 누가 언제 어디에서 누구의 감독 기록을 봤는지 남긴다. 남기지 못하면 보여 주지도 않는다. */
@Injectable()
export class AccessLog {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async write(
    viewerId: string,
    action: AccessAction,
    target: AccessTarget,
    request: Request,
  ): Promise<void> {
    const inviteIds = await this.findInviteIds(target);
    if (inviteIds.length === 0) {
      return;
    }
    const { segmentId, photoId } = request.params;
    // 가드는 주소를 검증하는 파이프보다 먼저 실행된다. 형식이 틀리면 파이프가 400으로 거절한다.
    const fileId = z.uuid().safeParse(segmentId ?? photoId);
    await this.db.insert(proctoringAccessLogs).values(
      inviteIds.map((inviteId) => ({
        viewerId,
        inviteId,
        action,
        sessionId: target.sessionId ?? null,
        fileId: fileId.success ? fileId.data : null,
        ipAddress: readAddress(request),
      })),
    );
  }

  private async findInviteIds({
    sessionId,
    inviteTokens = [],
  }: AccessTarget): Promise<string[]> {
    const invites =
      sessionId === undefined
        ? await this.db
            .select({ id: examInvites.id })
            .from(examInvites)
            .where(inArray(examInvites.token, [...inviteTokens]))
        : await this.db
            .select({ id: examInvites.id })
            .from(proctoringSessions)
            .innerJoin(
              examInvites,
              eq(examInvites.token, proctoringSessions.inviteToken),
            )
            .where(eq(proctoringSessions.id, sessionId));
    return invites.map(({ id }) => id);
  }
}

/** 요청은 모두 웹을 거치므로 웹이 전한 주소를 쓴다. 브라우저가 헤더를 직접 보내면 바꿀 수 있어 참고로만 본다. */
function readAddress(request: Request): string | null {
  const forwarded = request.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  const address = forwarded || request.socket.remoteAddress;
  return address?.slice(0, MAX_ADDRESS_LENGTH) ?? null;
}
