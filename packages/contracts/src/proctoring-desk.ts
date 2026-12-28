import { z } from 'zod';

/** 시작하기 전에 치우는 물건 */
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

const ratioSchema = z.number().min(0).max(1);

/**
 * - object: 치울 물건. 이름이 자주 틀려 자리만 알린다
 * - other-person: 주변 영상에 나온 사람
 * - extra-screen: 주변 영상의 한 장면에 화면이 둘 이상 나왔을 때의 화면
 */
export const clutterNameSchema = z.enum([
  'object',
  'other-person',
  'extra-screen',
]);

/** 주변 영상의 길이. 앞의 10초는 방을 한 바퀴 돌고, 나머지는 책상 아래와 바닥을 찍는다. */
export const SURROUNDINGS_SECONDS = 15;

/** 사진이나 영상에서 찾은 것. 예전에는 물건의 이름도 찾았으므로 그때의 기록에는 deskItemSchema의 이름이 있을 수 있다. */
export const foundObjectSchema = z.object({
  name: z.union([clutterNameSchema, deskItemSchema, placementPartSchema]),
  score: ratioSchema,
  /** 주변 영상에서 찾았으면 영상이 시작된 때부터 지난 시간 */
  atMs: z
    .int()
    .min(0)
    .max(SURROUNDINGS_SECONDS * 1000)
    .optional(),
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
  objects: z.array(foundObjectSchema),
});
export type PhotoCheck = z.infer<typeof photoCheckSchema>;
