import type { DetectedPart } from '@project-c/contracts';
import type { ObjectClasses } from './object-detector.js';

/** 배치 사진에서 찾는 것과 Objects365의 번호. monitor는 Monitor/TV와 Laptop, person은 Person이다. 손은 목록에 없다. */
export const placementClasses: ObjectClasses<DetectedPart> = [
  { name: 'monitor', classIds: [38, 74] },
  { name: 'person', classIds: [1] },
];

/**
 * 이 점수부터 찾은 것으로 본다. 조정용 사진 29장에서 모니터나 노트북이 뚜렷한 8장은 0.61 이상, 없는 16장은 0.36
 * 이하였고, 사람이 있는 8장은 0.73 이상, 없는 18장은 0.50 이하였다.
 */
export const MIN_PLACEMENT_SCORE = 0.55;
