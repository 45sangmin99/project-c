import { z } from 'zod';
import { deskItemSchema, photoCheckSchema } from './proctoring-desk.js';
import { proctoringFilesSchema } from './proctoring-files.js';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/**
 * 시작하기 전에 찍은 것. id-card는 휴대폰에서 가린 이미지만 보낸다.
 * surroundings는 책상과 주변을 둘러보며 찍은 짧은 영상이고, 나머지는 사진이다.
 */
export const photoKindSchema = z.enum([
  'face',
  'id-card',
  'surroundings',
  'desk',
  'placement',
]);
export type PhotoKind = z.infer<typeof photoKindSchema>;

/** 컴퓨터가 올릴 수 있는 사진. 종류를 늘리려면 여기나 휴대폰의 목록에 더한다. */
export const computerPhotoKindSchema = photoKindSchema.extract(['face']);
/** 연결한 휴대폰이 올릴 수 있는 사진 */
export const phonePhotoKindSchema = photoKindSchema.extract([
  'id-card',
  'surroundings',
  'desk',
  'placement',
]);

export const reservePhotoSchema = z.object({
  id: z.uuid(),
  kind: photoKindSchema,
  mimeType: z.enum(['image/jpeg', 'video/webm', 'video/mp4']),
  byteSize: z.int().positive().max(MAX_PHOTO_BYTES),
});
export type ReservePhoto = z.infer<typeof reservePhotoSchema>;

export const reserveComputerPhotoSchema = reservePhotoSchema.extend({
  kind: computerPhotoKindSchema,
  mimeType: z.literal('image/jpeg'),
});
export type ReserveComputerPhoto = z.infer<typeof reserveComputerPhotoSchema>;

export const reservePhonePhotoSchema = reservePhotoSchema
  .extend({ kind: phonePhotoKindSchema })
  .refine(
    ({ kind, mimeType }) =>
      (kind === 'surroundings') === (mimeType !== 'image/jpeg'),
    { message: '책상과 주변은 영상으로, 나머지는 사진으로 올린다' },
  );
export type ReservePhonePhoto = z.infer<typeof reservePhonePhotoSchema>;

export const photoUploadSchema = z.object({
  /** 이미 받은 사진이면 null이다. */
  uploadUrl: z.url().nullable(),
});
export type PhotoUpload = z.infer<typeof photoUploadSchema>;

export const proctoringPhotoSchema = z.object({
  id: z.uuid(),
  kind: photoKindSchema,
  createdAt: z.iso.datetime(),
  /** 응시자가 확인하고 넘어간 시각. desk와 placement가 아니거나 아직 확인하지 않았으면 null이다. */
  acceptedAt: z.iso.datetime().nullable(),
  /** 서버가 물건을 찾은 결과. desk와 placement에만 있다. */
  check: photoCheckSchema.nullable(),
});
export type ProctoringPhoto = z.infer<typeof proctoringPhotoSchema>;

export const proctoringPhotosSchema = z.object({
  sessionId: z.uuid(),
  files: proctoringFilesSchema,
  /** 종류마다 마지막에 올린 것 하나만 있다. 파일을 폐기해도 확인한 결과와 함께 남는다. */
  photos: z.array(proctoringPhotoSchema),
  /** 체크리스트에서 치웠다고 확인한 물건 */
  clearedItems: z.array(deskItemSchema),
});
export type ProctoringPhotos = z.infer<typeof proctoringPhotosSchema>;
