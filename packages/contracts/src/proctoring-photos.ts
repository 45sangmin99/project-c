import { z } from 'zod';
import { foundObjectSchema, photoCheckSchema } from './proctoring-desk.js';
import { proctoringFilesSchema } from './proctoring-files.js';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** 모델이 사진 한 장에서 찾는 자리의 수 */
const MAX_FOUND_COUNT = 300;

/**
 * 시작하기 전에 찍은 사진. id-card는 휴대폰에서 가린 이미지만 보낸다. surroundings는 방을 둘러보며 찍은 소리 없는
 * 영상이다.
 */
export const photoKindSchema = z.enum([
  'face',
  'id-card',
  'desk',
  'surroundings',
  'placement',
]);
export type PhotoKind = z.infer<typeof photoKindSchema>;

/** 컴퓨터가 올릴 수 있는 사진. 종류를 늘리려면 여기나 휴대폰의 목록에 더한다. */
export const computerPhotoKindSchema = photoKindSchema.extract(['face']);
/** 연결한 휴대폰이 올릴 수 있는 사진 */
export const phonePhotoKindSchema = photoKindSchema.extract([
  'id-card',
  'desk',
  'surroundings',
  'placement',
]);
/** 휴대폰이 물건을 찾아 보는 사진. 치울 것이 없으면 저절로 넘어가고, 있으면 응시자가 고른다. */
export const checkedPhotoKindSchema = photoKindSchema.extract([
  'desk',
  'surroundings',
  'placement',
]);
export type CheckedPhotoKind = z.infer<typeof checkedPhotoKindSchema>;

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

/** 휴대폰이 신분증의 사진과 시작 전 얼굴 사진을 비교한 결과. 같은 사람인지는 담당자가 판단한다. */
export const faceMatchSchema = z.object({
  /** 비교한 얼굴 사진. 그 뒤에 얼굴 사진을 다시 찍었으면 이 결과를 쓰지 않는다. */
  facePhotoId: z.uuid(),
  /** 두 얼굴의 코사인 유사도. 한쪽에서라도 얼굴을 찾지 못했으면 null이다. */
  similarity: z.number().min(-1).max(1).nullable(),
});
export type FaceMatch = z.infer<typeof faceMatchSchema>;

/** 휴대폰은 사진을 올리기 전에 직접 확인하고, 그 결과를 함께 보낸다. */
export const reservePhonePhotoSchema = reservePhotoSchema
  .extend({
    kind: phonePhotoKindSchema,
    /** desk, surroundings, placement에서 찾은 것. 확인하지 못했거나 다른 종류면 null이다. */
    foundObjects: z.array(foundObjectSchema).max(MAX_FOUND_COUNT).nullable(),
    /** id-card를 비교한 결과. 비교하지 못했거나 다른 종류면 null이다. */
    faceMatch: faceMatchSchema.nullable(),
  })
  .refine(
    ({ kind, foundObjects }) =>
      foundObjects === null || checkedPhotoKindSchema.safeParse(kind).success,
    { message: '물건은 책상과 주변, 배치에서만 찾는다' },
  )
  .refine(
    ({ kind, mimeType }) =>
      (kind === 'surroundings') === (mimeType !== 'image/jpeg'),
    { message: '주변만 영상으로 받는다' },
  )
  .refine(({ kind, faceMatch }) => faceMatch === null || kind === 'id-card', {
    message: '얼굴은 신분증에서만 비교한다',
  });
export type ReservePhonePhoto = z.infer<typeof reservePhonePhotoSchema>;

/** 휴대폰이 신분증과 비교할 얼굴 사진. 아직 올리지 않았으면 null이다. */
export const phoneFacePhotoSchema = z.object({
  photo: z.object({ id: z.uuid(), url: z.url() }).nullable(),
});
export type PhoneFacePhoto = z.infer<typeof phoneFacePhotoSchema>;

export const photoUploadSchema = z.object({
  /** 이미 받은 사진이거나, 사진을 받지 않는 연습이면 null이다. */
  uploadUrl: z.url().nullable(),
});
export type PhotoUpload = z.infer<typeof photoUploadSchema>;

export const proctoringPhotoSchema = z.object({
  id: z.uuid(),
  kind: photoKindSchema,
  createdAt: z.iso.datetime(),
  /** 휴대폰이 결과를 보고 넘어간 시각. 물건을 찾는 사진이 아니거나 다시 찍어야 하면 null이다. */
  acceptedAt: z.iso.datetime().nullable(),
  /** 휴대폰이 물건을 찾은 결과. 넘어갔는데도 물건이 남아 있으면 응시자가 보고도 그대로 제출한 것이다. */
  check: photoCheckSchema.nullable(),
  /** 휴대폰이 얼굴을 비교한 결과. id-card에만 있고, 비교하지 못했으면 null이다. */
  faceMatch: faceMatchSchema.nullable(),
});
export type ProctoringPhoto = z.infer<typeof proctoringPhotoSchema>;

export const proctoringPhotosSchema = z.object({
  sessionId: z.uuid(),
  files: proctoringFilesSchema,
  /** 종류마다 마지막에 올린 것 하나만 있다. 파일을 폐기해도 확인한 결과와 함께 남는다. */
  photos: z.array(proctoringPhotoSchema),
  /** 응시자가 책상을 모두 치웠다고 확인한 시각. 아직이면 null이다. */
  deskClearedAt: z.iso.datetime().nullable(),
});
export type ProctoringPhotos = z.infer<typeof proctoringPhotosSchema>;
