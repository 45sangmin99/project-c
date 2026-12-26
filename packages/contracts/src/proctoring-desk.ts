import { z } from 'zod';

/** 시작하기 전에 치우는 물건. 체크리스트와 책상 사진 확인이 함께 쓴다. */
export const deskItemSchema = z.enum([
  'phone',
  'book',
  'sticky-note',
  'earphones',
  'smartwatch',
  'tablet',
]);
export type DeskItem = z.infer<typeof deskItemSchema>;

/** 배치 사진에 함께 나와야 하는 것. monitor에는 노트북의 화면도 들어간다. */
export const placementPartSchema = z.enum(['monitor', 'person', 'hand']);
export type PlacementPart = z.infer<typeof placementPartSchema>;

/**
 * 그중 휴대폰이 자동으로 찾는 것. 손은 응시자가 사진을 보고 직접 확인한다. 예전에는 손도 찾았으므로 그때 확인한
 * 사진의 기록에는 손이 있을 수 있다.
 */
export const detectedPartSchema = placementPartSchema.exclude(['hand']);
export type DetectedPart = z.infer<typeof detectedPartSchema>;

export const deskChecklistSchema = z.object({
  /** 응시자가 치웠다고 하나씩 확인한 물건 */
  clearedItems: z.array(deskItemSchema).max(deskItemSchema.options.length),
});
export type DeskChecklist = z.infer<typeof deskChecklistSchema>;

const ratioSchema = z.number().min(0).max(1);

/**
 * 사진에서 찾은 것. 책상에서는 이름이 자주 틀려 자리만 찾고 object라고 적는다. 예전에는 물건의 이름도 찾았으므로
 * 그때 확인한 사진의 기록에는 deskItemSchema의 이름이 있을 수 있다.
 */
export const foundObjectSchema = z.object({
  name: z.union([z.literal('object'), deskItemSchema, placementPartSchema]),
  score: ratioSchema,
  /** 사진의 너비와 높이를 1로 본 위치 */
  box: z.object({
    x: ratioSchema,
    y: ratioSchema,
    width: ratioSchema,
    height: ratioSchema,
  }),
});
export type FoundObject = z.infer<typeof foundObjectSchema>;

/**
 * - done: 휴대폰이 확인했다. 찾은 것이 없을 수도 있다
 * - unavailable: 휴대폰이 모델을 받거나 돌리지 못해 확인하지 못했다. 이대로 넘어갈 수 있다
 */
export const photoCheckStatusSchema = z.enum(['done', 'unavailable']);
export type PhotoCheckStatus = z.infer<typeof photoCheckStatusSchema>;

export const photoCheckSchema = z.object({
  status: photoCheckStatusSchema,
  objects: z.array(
    foundObjectSchema.extend({
      /** 응시자가 치울 물건이 아니라고 답했는지 */
      isDismissed: z.boolean(),
    }),
  ),
});
export type PhotoCheck = z.infer<typeof photoCheckSchema>;

/** 응시자가 책상이나 배치 사진을 확인하고 다음으로 넘어갈 때 보낸다. */
export const acceptPhotoSchema = z.object({
  /** 치울 물건이 아니라고 답한 물건이 check.objects에서 몇 번째인지 */
  dismissedIndexes: z.array(z.int().nonnegative()).max(1000),
});
export type AcceptPhoto = z.infer<typeof acceptPhotoSchema>;
