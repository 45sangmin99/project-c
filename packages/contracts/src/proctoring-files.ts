import { z } from 'zod';

const dateTimeSchema = z.iso.datetime();

/** 영상과 사진을 보관하는 날. 시작한 때부터 센다. 담당자가 검토를 마치면 더 일찍 폐기한다. */
export const FILE_RETENTION_DAYS = 14;
/** 영상과 사진을 뺀 기록을 보관하는 날. 시험 테이블이 생기면 기업이 정한 기간을 쓴다. */
export const RECORD_RETENTION_DAYS = 90;

/**
 * 영상과 사진을 폐기한 이유
 * - expired: 보관 기간이 지났다.
 * - reviewed: 담당자가 검토를 완료했다.
 */
export const filesDiscardReasonSchema = z.enum(['expired', 'reviewed']);
export type FilesDiscardReason = z.infer<typeof filesDiscardReasonSchema>;

/**
 * 감독의 영상과 사진이 남아 있는지
 * - kept: 볼 수 있다. expiresAt이 지나면 폐기한다.
 * - deleting: 폐기하기로 해서 볼 수 없지만, 파일을 아직 다 지우지 못했다.
 * - deleted: 모두 지웠다.
 */
export const proctoringFilesSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('kept'), expiresAt: dateTimeSchema }),
  z.object({
    status: z.literal('deleting'),
    reason: filesDiscardReasonSchema,
  }),
  z.object({
    status: z.literal('deleted'),
    reason: filesDiscardReasonSchema,
    deletedAt: dateTimeSchema,
  }),
]);
export type ProctoringFiles = z.infer<typeof proctoringFilesSchema>;
