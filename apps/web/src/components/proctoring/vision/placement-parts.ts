import type { DetectedPart, FoundObject } from '@project-c/contracts';
import { clipToImage, removeOverlaps } from './boxes';
import type { Detection } from './object-detector';

/** 배치 사진에서 찾는 것과 Objects365의 번호. monitor는 Monitor/TV와 Laptop, person은 Person이다. 손은 목록에 없다. */
const PART_IDS: Readonly<Record<DetectedPart, readonly number[]>> = {
  monitor: [38, 74],
  person: [1],
};

/**
 * 이 점수부터 찾은 것으로 본다. 모델 파일을 바꾸면 다시 정한다. 조정용 사진 22장에서 모니터나 노트북을 찾은 6장은
 * 0.59 이상, 나머지는 0.30 이하였다. 나머지에는 옆이나 비스듬히 본 모니터 2장이 있어 이런 각도에서는 놓칠 수 있다.
 */
const MIN_SCORES: Readonly<Record<DetectedPart, number>> = {
  monitor: 0.45,
  person: 0.55,
};
const MAX_OVERLAP = 0.5;

/** 휴대폰을 옆에 세우고 찍은 사진에서 모니터와 상반신을 찾아 점수가 높은 것부터 돌려준다. */
export function findPlacementParts(
  detections: readonly Detection[],
): FoundObject[] {
  const parts: readonly DetectedPart[] = ['monitor', 'person'];
  return parts
    .flatMap((name) =>
      removeOverlaps(
        detections.filter(
          ({ classId, score }) =>
            PART_IDS[name].includes(classId) && score >= MIN_SCORES[name],
        ),
        MAX_OVERLAP,
      ).map(({ score, box }) => ({ name, score, box: clipToImage(box) })),
    )
    .sort((a, b) => b.score - a.score);
}
