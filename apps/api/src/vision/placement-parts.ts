import type { ObjectDescription } from './object-detector.js';

export type PlacementPart = 'monitor' | 'person' | 'hand';

/**
 * 휴대폰을 옆에 세우고 찍은 사진에 나와야 하는 것. 이 문구와 기준으로 정확도를 쟀으므로 바꾸면 다시 잰다.
 * person이나 hand 하나로만 물으면 사람과 손을 거의 찾지 못한다.
 */
export const placementParts: readonly ObjectDescription<PlacementPart>[] = [
  {
    name: 'monitor',
    texts: ['computer monitor', 'laptop', 'computer screen'],
  },
  {
    name: 'person',
    texts: [
      'person',
      'man',
      'woman',
      'a person sitting at a desk',
      'human face',
    ],
  },
  {
    name: 'hand',
    texts: ['hand', 'human hand', 'hands typing on a keyboard', 'fingers'],
    // 손은 작게 나와 점수가 낮다. 손이 없는 사진은 거의 모두 이보다 낮았다.
    minScore: 0.15,
  },
];
