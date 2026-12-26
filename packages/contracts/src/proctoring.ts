import { z } from 'zod';

const dateTimeSchema = z.iso.datetime();

export const proctoringModeSchema = z.enum(['practice', 'exam']);
export type ProctoringMode = z.infer<typeof proctoringModeSchema>;

/** camera에는 마이크 소리도 들어 있다. */
export const recordingChannelSchema = z.enum(['camera', 'screen', 'phone']);
export type RecordingChannel = z.infer<typeof recordingChannelSchema>;

/** 컴퓨터에서 녹화하는 영상. 휴대폰은 다른 권한으로 올린다. */
export const computerChannelSchema = recordingChannelSchema.exclude(['phone']);
export type ComputerChannel = z.infer<typeof computerChannelSchema>;

export const createProctoringSessionSchema = z
  .object({
    mode: proctoringModeSchema,
    problemId: z.string().min(1).max(100),
    inviteToken: z.string().min(1).max(200).nullable(),
  })
  .refine(
    ({ mode, inviteToken }) => (mode === 'exam') === (inviteToken !== null),
    {
      message: '기업 시험에만 초대 토큰을 넣는다',
    },
  );
export type CreateProctoringSession = z.infer<
  typeof createProctoringSessionSchema
>;

export const proctoringSessionSchema = z.object({
  id: z.uuid(),
  mode: proctoringModeSchema,
  startedAt: dateTimeSchema.nullable(),
  endedAt: dateTimeSchema.nullable(),
  /** 응답을 만든 때의 서버 시각. 브라우저의 시계를 맞추는 데 쓴다. */
  serverTime: dateTimeSchema,
});
export type ProctoringSession = z.infer<typeof proctoringSessionSchema>;

export const endProctoringSessionSchema = z.object({
  endedAt: dateTimeSchema,
});
export type EndProctoringSession = z.infer<typeof endProctoringSessionSchema>;

/** 창이 가려지면 브라우저가 타이머를 늦춰 조각이 길어질 수 있어 넉넉하게 잡는다. */
const MAX_SEGMENT_MS = 5 * 60 * 1000;
const MAX_SEGMENT_BYTES = 50 * 1024 * 1024;

export const recordingSegmentSchema = z.object({
  id: z.uuid(),
  channel: recordingChannelSchema,
  startedAt: dateTimeSchema,
  durationMs: z.int().positive().max(MAX_SEGMENT_MS),
});
export type RecordingSegment = z.infer<typeof recordingSegmentSchema>;

export const reserveSegmentSchema = recordingSegmentSchema.extend({
  mimeType: z.enum(['video/webm', 'video/mp4']),
  byteSize: z.int().positive().max(MAX_SEGMENT_BYTES),
});
export type ReserveSegment = z.infer<typeof reserveSegmentSchema>;

export const reserveComputerSegmentSchema = reserveSegmentSchema.extend({
  channel: computerChannelSchema,
});
export type ReserveComputerSegment = z.infer<
  typeof reserveComputerSegmentSchema
>;

export const segmentUploadSchema = z.object({
  /** 이미 받은 조각이면 null이다. */
  uploadUrl: z.url().nullable(),
});
export type SegmentUpload = z.infer<typeof segmentUploadSchema>;

export const recordingGapSchema = z.object({
  channel: recordingChannelSchema,
  startedAt: dateTimeSchema,
  endedAt: dateTimeSchema,
});
export type RecordingGap = z.infer<typeof recordingGapSchema>;

export const proctoringRecordSchema = z.object({
  id: z.uuid(),
  startedAt: dateTimeSchema,
  /** 응시자가 끝내지 않고 나갔으면 null이다. */
  endedAt: dateTimeSchema.nullable(),
  expiresAt: dateTimeSchema,
  segments: z.array(recordingSegmentSchema),
  gaps: z.array(recordingGapSchema),
});
export type ProctoringRecord = z.infer<typeof proctoringRecordSchema>;
