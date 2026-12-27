import type { FoundObject } from '@project-c/contracts';
import { clipToImage, removeOverlaps } from './boxes';
import type { Detection } from './object-detector';

// 주변 영상과 배치 사진에서 시험에 쓸 만한 물건을 찾는다. 책상 위와 달리 가구나 가전도 나오므로 정해 둔 종류만 본다.
// 기준은 공개 사진으로 정했다. 물건 88개 가운데 64개를 찾았고, 영상처럼 흐리게 만들어도 57~64개였다. 방을 찍은 사진
// 47장에서는 7장에 표시했다. 숫자는 Objects365의 번호다.

const PERSON_ID = 1;
const BOOK_ID = 19;
/** 모니터와 TV, 노트북 */
const SCREEN_IDS: ReadonlySet<number> = new Set([38, 74]);
/** 스마트워치, 휴대폰, 이어폰, 헤드폰, 태블릿, 메모지 */
const SMALL_IDS: ReadonlySet<number> = new Set([43, 62, 126, 208, 244, 282]);

interface Limit {
  readonly minScore: number;
  /** 사진 넓이에 대한 비율 */
  readonly minArea: number;
}

const SMALL_LIMIT: Limit = { minScore: 0.3, minArea: 0.0005 };
/** 멀리 있는 책장의 책까지 치우라고 하지 않는다. */
const BOOK_LIMIT: Limit = { minScore: 0.4, minArea: 0.004 };
/** 벽에 걸린 초상화와 사진은 작고 점수가 낮다. */
const PERSON_LIMIT: Limit = { minScore: 0.6, minArea: 0.03 };
const SCREEN_LIMIT: Limit = { minScore: 0.5, minArea: 0.005 };
const MAX_OVERLAP = 0.5;

/** 휴대폰, 태블릿, 책, 메모지, 이어폰, 스마트워치의 자리. 이름은 자주 틀리므로 알리지 않는다. */
export function findSuspiciousObjects(
  detections: readonly Detection[],
): FoundObject[] {
  return toFound(
    'object',
    removeOverlaps(
      detections.filter(
        (found) =>
          (SMALL_IDS.has(found.classId) && isWithin(found, SMALL_LIMIT)) ||
          (found.classId === BOOK_ID && isWithin(found, BOOK_LIMIT)),
      ),
      MAX_OVERLAP,
    ),
  );
}

/** 물건에 더해 다른 사람과, 한 장면에 둘 이상 나온 화면도 찾는다. */
export function findSurroundingClutter(
  detections: readonly Detection[],
): FoundObject[] {
  const people = detections.filter(
    (found) => found.classId === PERSON_ID && isWithin(found, PERSON_LIMIT),
  );
  const screens = removeOverlaps(
    detections.filter(
      (found) => SCREEN_IDS.has(found.classId) && isWithin(found, SCREEN_LIMIT),
    ),
    MAX_OVERLAP,
  );
  return [
    ...toFound('other-person', removeOverlaps(people, MAX_OVERLAP)),
    ...(screens.length > 1 ? toFound('extra-screen', screens) : []),
    ...findSuspiciousObjects(detections),
  ];
}

function isWithin(
  { score, box }: Detection,
  { minScore, minArea }: Limit,
): boolean {
  return score >= minScore && box.width * box.height >= minArea;
}

/**
 * 휴대폰을 든 사람의 손과 다리로 보이는 것을 뺀다. 화면 아래에서 올라오고 위쪽까지 닿지 않는다. 책상 아래와 바닥을
 * 찍을 때만 쓴다. 방을 찍을 때는 앉아 있는 다른 사람도 이렇게 보인다.
 */
export function dropOwnBody(found: readonly FoundObject[]): FoundObject[] {
  return found.filter(
    ({ name, box }) =>
      !(name === 'other-person' && box.y + box.height > 0.98 && box.y > 0.35),
  );
}

function toFound(
  name: FoundObject['name'],
  found: readonly Detection[],
): FoundObject[] {
  return found.map(({ score, box }) => ({
    name,
    score,
    box: clipToImage(box),
  }));
}
