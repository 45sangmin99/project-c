import { z } from 'zod';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** id-card는 휴대폰에서 가린 이미지만 보낸다. */
export const photoKindSchema = z.enum(['face', 'id-card', 'desk', 'placement']);
export type PhotoKind = z.infer<typeof photoKindSchema>;

/** 컴퓨터가 올릴 수 있는 사진. 종류를 늘리려면 여기나 휴대폰의 목록에 더한다. */
export const computerPhotoKindSchema = photoKindSchema.extract(['face']);
/** 연결한 휴대폰이 올릴 수 있는 사진 */
export const phonePhotoKindSchema = photoKindSchema.extract(['id-card']);

export const reservePhotoSchema = z.object({
  id: z.uuid(),
  kind: photoKindSchema,
  mimeType: z.literal('image/jpeg'),
  byteSize: z.int().positive().max(MAX_PHOTO_BYTES),
});
export type ReservePhoto = z.infer<typeof reservePhotoSchema>;

export const reserveComputerPhotoSchema = reservePhotoSchema.extend({
  kind: computerPhotoKindSchema,
});
export type ReserveComputerPhoto = z.infer<typeof reserveComputerPhotoSchema>;

export const reservePhonePhotoSchema = reservePhotoSchema.extend({
  kind: phonePhotoKindSchema,
});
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
});
export type ProctoringPhoto = z.infer<typeof proctoringPhotoSchema>;

export const proctoringPhotosSchema = z.object({
  sessionId: z.uuid(),
  /** 종류마다 마지막에 올린 것 하나만 있다. */
  photos: z.array(proctoringPhotoSchema),
});
export type ProctoringPhotos = z.infer<typeof proctoringPhotosSchema>;
