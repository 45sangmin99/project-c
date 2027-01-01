import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isGeneratedExam,
  examToolsSchema,
  type ClaimInvite,
  CONSENT_NOTICE_VERSION,
  type ExamInvite,
  getRequiredConsents,
} from '@project-c/contracts';
import {
  type Database,
  assessmentPlans,
  examConsents,
  assessmentRuns,
  examInvites,
  exams,
  organizations,
  proctoringSessions,
} from '@project-c/database';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { isOpenToday, today } from './korean-date.js';
import { deleteStaleDrafts } from './stale-drafts.js';

@Injectable()
export class InvitesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findInvite(token: string, userId: string | null): Promise<ExamInvite> {
    const [invite] = await this.db
      .select({
        id: examInvites.id,
        token: examInvites.token,
        applicantName: examInvites.applicantName,
        company: organizations.name,
        contact: organizations.contact,
        examName: exams.name,
        problemId: exams.problemId,
        timeLimitMinutes: exams.timeLimitMinutes,
        isProctored: exams.isProctored,
        // 초대 안내에는 모델 설정만 공개한다. 문제와 평가 기준은 내보내지 않는다.
        tools: sql<unknown>`${assessmentPlans.definition} -> 'tools'`,
        startsOn: exams.startsOn,
        endsOn: exams.endsOn,
        retentionDays: exams.retentionDays,
        state: examInvites.state,
        finishedAt: examInvites.finishedAt,
        withdrawnAt: examInvites.withdrawnAt,
        userId: examInvites.userId,
        today,
      })
      .from(examInvites)
      .innerJoin(exams, eq(exams.id, examInvites.examId))
      .leftJoin(assessmentPlans, eq(assessmentPlans.examId, exams.id))
      .innerJoin(organizations, eq(organizations.id, exams.organizationId))
      .where(eq(examInvites.token, token));
    if (!invite) {
      throw new NotFoundException();
    }
    const isMine = userId !== null && invite.userId === userId;
    return {
      token: invite.token,
      applicantName: invite.applicantName,
      company: invite.company,
      contact: invite.contact,
      examName: invite.examName,
      problemId: invite.problemId,
      timeLimitMinutes: invite.timeLimitMinutes,
      isProctored: invite.isProctored,
      tools: examToolsSchema.optional().parse(invite.tools ?? undefined),
      startsOn: invite.startsOn,
      endsOn: invite.endsOn,
      retentionDays: invite.retentionDays,
      state: invite.state,
      finishedAt: invite.finishedAt?.toISOString() ?? null,
      owner: invite.userId === null ? 'none' : isMine ? 'mine' : 'other',
      hasConsented:
        isMine && (await this.hasConsented(invite.id, invite.isProctored)),
      hasWithdrawn: isMine && invite.withdrawnAt !== null,
      today: invite.today,
    };
  }

  /**
   * 동의를 저장하고 초대를 이 계정에 묶는다. 여러 번 불러도 된다.
   * 두 계정이 동시에 눌러도 수정 조건 때문에 하나만 묶인다. 나머지는 403이다.
   */
  async claimInvite(
    token: string,
    userId: string,
    { consents, noticeVersion }: ClaimInvite,
  ): Promise<void> {
    if (noticeVersion !== CONSENT_NOTICE_VERSION) {
      throw new ConflictException('응시 기록 안내가 바뀌었습니다.');
    }
    await this.db.transaction(async (tx) => {
      const [invite] = await tx
        .update(examInvites)
        .set({
          userId,
          claimedAt: sql`coalesce(${examInvites.claimedAt}, now())`,
        })
        .from(exams)
        .where(
          and(
            eq(examInvites.token, token),
            eq(exams.id, examInvites.examId),
            or(isNull(examInvites.userId), eq(examInvites.userId, userId)),
          ),
        )
        .returning({
          id: examInvites.id,
          state: examInvites.state,
          withdrawnAt: examInvites.withdrawnAt,
          isProctored: exams.isProctored,
          isOpen: isOpenToday,
        });
      // 여기서 던지면 방금 묶은 것도 되돌린다.
      if (!invite) {
        throw new ForbiddenException('다른 계정으로 시작한 초대입니다.');
      }
      if (
        !invite.isOpen ||
        invite.state === 'completed' ||
        invite.withdrawnAt !== null
      ) {
        throw new ConflictException('지금은 응시할 수 없는 초대입니다.');
      }
      const required = getRequiredConsents(invite.isProctored);
      if (!required.every((kind) => consents.includes(kind))) {
        throw new ConflictException('필요한 항목에 모두 동의해야 합니다.');
      }
      await tx
        .insert(examConsents)
        .values(
          required.map((kind) => ({
            inviteId: invite.id,
            userId,
            kind,
            noticeVersion,
          })),
        )
        .onConflictDoNothing();
    });
  }

  /**
   * 동의를 철회하고 기록을 지운다. 언제든 할 수 있고 되돌릴 수 없다. 여러 번 불러도 된다.
   * 영상과 사진은 만료시킨다. 이때부터 볼 수도 올릴 수도 없고, 한 시간마다 도는 정리 작업이 파일을 지운다.
   * 동의했다가 철회한 사실은 증명할 수 있게 남긴다.
   */
  async withdrawConsent(token: string, userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [invite] = await tx
        .update(examInvites)
        .set({
          withdrawnAt: sql`coalesce(${examInvites.withdrawnAt}, now())`,
        })
        .where(
          and(eq(examInvites.token, token), eq(examInvites.userId, userId)),
        )
        .returning({ id: examInvites.id });
      if (!invite) {
        throw new NotFoundException();
      }
      await tx
        .update(proctoringSessions)
        .set({
          expiresAt: sql`now() - interval '1 minute'`,
          filesExpireAt: sql`now() - interval '1 minute'`,
        })
        .where(
          and(
            eq(proctoringSessions.inviteToken, token),
            gt(proctoringSessions.expiresAt, sql`now()`),
          ),
        );
      // 담당자의 검토 이력도 외래 키의 cascade로 함께 지운다.
      await tx
        .delete(assessmentRuns)
        .where(eq(assessmentRuns.inviteId, invite.id));
      await deleteStaleDrafts(tx, userId);
    });
  }

  /** 이 계정이 이 문제의 시험을 지금 시작할 수 있는지. 아니면 이유에 맞는 응답으로 실패한다. */
  async assertCanStart(
    token: string,
    userId: string,
    problemId: string,
  ): Promise<void> {
    const [invite] = await this.db
      .select({
        id: examInvites.id,
        userId: examInvites.userId,
        state: examInvites.state,
        withdrawnAt: examInvites.withdrawnAt,
        isProctored: exams.isProctored,
        isOpen: isOpenToday,
      })
      .from(examInvites)
      .innerJoin(exams, eq(exams.id, examInvites.examId))
      .where(and(eq(examInvites.token, token), eq(exams.problemId, problemId)));
    if (!invite || (isGeneratedExam(problemId) && !invite.isProctored)) {
      throw new NotFoundException();
    }
    if (invite.userId !== userId) {
      throw new ForbiddenException('이 계정에 묶인 초대가 아닙니다.');
    }
    // 마감 전에 시작했으면 마감이 지나도 이어서 볼 수 있다.
    const canStart =
      invite.state === 'in-progress' ||
      (invite.state === 'not-started' && invite.isOpen);
    if (
      !canStart ||
      invite.withdrawnAt !== null ||
      !(await this.hasConsented(invite.id, invite.isProctored))
    ) {
      throw new ConflictException('지금은 응시할 수 없는 초대입니다.');
    }
  }

  private async hasConsented(
    inviteId: string,
    isProctored: boolean,
  ): Promise<boolean> {
    const agreed = await this.db
      .select({ kind: examConsents.kind })
      .from(examConsents)
      .where(
        and(
          eq(examConsents.inviteId, inviteId),
          eq(examConsents.noticeVersion, CONSENT_NOTICE_VERSION),
        ),
      );
    const kinds = agreed.map(({ kind }) => kind);
    return getRequiredConsents(isProctored).every((kind) =>
      kinds.includes(kind),
    );
  }
}
