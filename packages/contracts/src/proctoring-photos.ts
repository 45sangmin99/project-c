import { z } from 'zod';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** id-card는 휴대폰에서 가린 이미지만 보낸다. */
export const photoKindSchema = z.enum(['face', 'id-card', 'desk', 'placement']);
export type PhotoKind = z.infer<typeof photoKindSchema>;

export const reservePhotoSchema = z.object({
  id: z.uuid(),
  kind: photoKindSchema,
  mimeType: z.literal('image/jpeg'),
  byteSize: z.int().positive().max(MAX_PHOTO_BYTES),
});
export type ReservePhoto = z.infer<typeof reservePhotoSchema>;

export const proctoringPhotoSchema = z.object({
  id: z.uuid(),
  kind: photoKindSchema,
  createdAt: z.iso.datetime(),
});
export type ProctoringPhoto = z.infer<typeof proctoringPhotoSchema>;
