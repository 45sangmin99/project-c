import { z } from 'zod';
import { proctoringFilesSchema } from './proctoring-files.js';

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

/** 웹캠에서 이 간격으로 얼굴을 센다. */
export const FACE_SAMPLE_MS = 1000;

/** 조각의 처음부터 FACE_SAMPLE_MS마다 센 얼굴 수. 세지 못한 때는 null이다. */
export const faceCountsSchema = z
  .array(z.int().nonnegative().max(1000).nullable())
  .max(MAX_SEGMENT_MS / FACE_SAMPLE_MS);
export type FaceCounts = z.infer<typeof faceCountsSchema>;

/**
 * 얼굴 수와 같은 때에 잰, 고개를 옆으로 돌린 각도. 웹캠을 똑바로 보면 0이고 영상의 오른쪽이 양수다.
 * 얼굴이 하나가 아니거나 재지 못한 때는 null이다.
 */
export const headYawsSchema = z
  .array(z.int().min(-90).max(90).nullable())
  .max(MAX_SEGMENT_MS / FACE_SAMPLE_MS);
export type HeadYaws = z.infer<typeof headYawsSchema>;

/** 시험 중에는 이 간격으로 웹캠의 얼굴을 시작 전 얼굴 사진과 비교한다. 조각 하나에 한 번쯤이다. */
export const FACE_COMPARE_MS = 10_000;

export const reserveComputerSegmentSchema = reserveSegmentSchema
  .extend({
    channel: computerChannelSchema,
    /**
     * 응시자의 컴퓨터가 웹캠에서 센 얼굴 수. 하나도 세지 못했거나 화면 영상이면 null이다. 이 값이 없던 때에 열어 둔
     * 화면이 보낸 영상도 받는다.
     */
    faceCounts: faceCountsSchema.nullable().default(null),
    /** 웹캠의 얼굴과 시작 전 얼굴 사진의 코사인 유사도. 비교하지 못했거나 화면 영상이면 null이다. */
    faceSimilarity: z.number().min(-1).max(1).nullable().default(null),
    /** 응시자의 컴퓨터가 웹캠에서 잰 고개의 방향. 하나도 재지 못했거나 화면 영상이면 null이다. */
    headYaws: headYawsSchema.nullable().default(null),
  })
  .refine(
    ({ channel, faceCounts, faceSimilarity, headYaws }) =>
      channel === 'camera' ||
      (faceCounts === null && faceSimilarity === null && headYaws === null),
    { message: '얼굴은 웹캠 영상에서만 확인한다' },
  );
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

export const flagVerdictSchema = z.enum(['ok', 'suspicious']);
export type FlagVerdict = z.infer<typeof flagVerdictSchema>;

export const proctoringFlagTypeSchema = z.enum([
  'window-left',
  'monitor-added',
  'no-face',
  'multiple-faces',
  'different-face',
  'head-turned',
  'recording-gap',
]);
export type ProctoringFlagType = z.infer<typeof proctoringFlagTypeSchema>;

/** 저장한 사실에 기준을 적용해 읽을 때마다 계산한 의심 장면 */
export const proctoringFlagSchema = z.object({
  /** 종류와 시작 시각으로 만든 이름. 담당자가 판단할 장면을 이 값으로 고른다. */
  key: z.string(),
  type: proctoringFlagTypeSchema,
  /** 녹화가 끊긴 장면에만 있다. */
  channel: recordingChannelSchema.nullable(),
  startedAt: dateTimeSchema,
  endedAt: dateTimeSchema,
  /** 짧게 되풀이한 것을 묶은 장면이면 하나씩의 시각. 시작한 순서로 있다. 한 번에 이어진 장면이면 null이다. */
  repeats: z
    .array(z.object({ startedAt: dateTimeSchema, endedAt: dateTimeSchema }))
    .min(1)
    .nullable()
    .default(null),
  /** 담당자가 아직 보지 않았으면 null이다. 응시자에게는 항상 null을 준다. */
  verdict: flagVerdictSchema.nullable(),
});
export type ProctoringFlag = z.infer<typeof proctoringFlagSchema>;

/** 웹캠 영상은 있지만 응시자의 컴퓨터가 얼굴을 세지 못한 구간. 얼굴이 없는 것과 다르다. */
export const uncheckedFacesSchema = z.object({
  startedAt: dateTimeSchema,
  endedAt: dateTimeSchema,
});
export type UncheckedFaces = z.infer<typeof uncheckedFacesSchema>;

export const proctoringRecordSchema = z.object({
  id: z.uuid(),
  startedAt: dateTimeSchema,
  /** 응시자가 끝내지 않고 나갔으면 null이다. */
  endedAt: dateTimeSchema.nullable(),
  /** 이 시각이 지나면 남은 기록을 모두 지운다. 영상과 사진은 더 일찍 폐기한다. */
  expiresAt: dateTimeSchema,
  files: proctoringFilesSchema,
  /**
   * 아직 응시하고 있는지. 이때는 검토를 완료할 수 없다.
   * 끝내지 않았어도 30분 동안 소식이 없으면 나간 것으로 보고 false다.
   */
  isInProgress: z.boolean(),
  /** 같은 초대로 먼저 시작한 응시 가운데 영상과 사진이 남은 수. 검토를 완료하면 함께 폐기한다. */
  earlierAttemptCount: z.int().nonnegative(),
  /** 영상이 있던 구간. 파일을 폐기해도 남는다. */
  segments: z.array(recordingSegmentSchema),
  gaps: z.array(recordingGapSchema),
  /** 시작한 순서 */
  flags: z.array(proctoringFlagSchema),
  uncheckedFaces: z.array(uncheckedFacesSchema),
  /** 웹캠의 얼굴을 시작 전 얼굴 사진과 비교한 조각의 수 */
  comparedFaceCount: z.int().nonnegative(),
});
export type ProctoringRecord = z.infer<typeof proctoringRecordSchema>;
