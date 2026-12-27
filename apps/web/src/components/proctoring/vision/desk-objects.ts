import type { FoundObject } from '@project-c/contracts';
import { type Box, clipToImage, getInsideRatio, removeOverlaps } from './boxes';
import type { Detection } from './object-detector';

// 책상 사진에서 시험에 필요한 것 말고 다른 물건이 있는지 찾는다. 모델은 자리는 잘 찾지만 이름은 자주 틀리므로
// (예: 칠판지우개를 프린터라고 한다) 이름을 알리지 않고 자리만 돌려준다.
// 아래 숫자는 Objects365의 번호다.

/** 책상 위에 있어도 되는 것. 모니터, 노트북, 키보드, 마우스, 본체 */
const ALLOWED_IDS: ReadonlySet<number> = new Set([38, 74, 107, 116, 160]);

/** 책상에 올려 둔 물건이 아닌 것. 사람, 의자, 책상, 수납장, 침대, 깔개, 냉난방기, 콘센트, 칠판 */
const SURROUNDING_IDS: ReadonlySet<number> = new Set([
  1, 3, 10, 13, 25, 48, 51, 61, 76, 81, 84, 99, 102, 122, 134, 168, 169, 176,
]);

const DESK_IDS: ReadonlySet<number> = new Set([10, 99, 168, 169]);
const SCREEN_IDS: ReadonlySet<number> = new Set([38, 74]);

/** 화면 앞에 세워 둘 수 있는 것. 책, 시계, 휴대폰, 이어폰, 헤드폰, 태블릿, 메모지 */
const CHECKLIST_IDS: ReadonlySet<number> = new Set([
  19, 43, 62, 126, 208, 244, 282,
]);

/** 이 점수부터 물건이 있는 것으로 본다. 모델 파일을 바꾸면 점수의 뜻도 달라지므로 다시 정한다. */
export const MIN_OBJECT_SCORE = 0.3;
const MIN_DESK_SCORE = 0.3;
const MIN_SCREEN_SCORE = 0.5;

const MAX_OVERLAP = 0.5;
/** 화면에 이만큼 들어가 있으면 화면에 나온 그림으로 본다. */
const MIN_ON_SCREEN_RATIO = 0.9;

/** 치워야 할 물건의 자리를 점수가 높은 것부터 돌려준다. */
export function findDeskObjects(
  detections: readonly Detection[],
  minScore = MIN_OBJECT_SCORE,
): FoundObject[] {
  const desk = detections.find(
    ({ classId, score }) => DESK_IDS.has(classId) && score >= MIN_DESK_SCORE,
  );
  const screens = detections.filter(
    ({ classId, score }) =>
      SCREEN_IDS.has(classId) && score >= MIN_SCREEN_SCORE,
  );
  const isOnScreen = ({ classId, box }: Detection) =>
    !CHECKLIST_IDS.has(classId) &&
    screens.some(
      (screen) => getInsideRatio(box, screen.box) >= MIN_ON_SCREEN_RATIO,
    );
  // 같은 자리에 이름을 둘 붙였으면 점수가 높은 이름을 따른다. 그래서 거르기 전에 겹친 것부터 뺀다.
  return removeOverlaps(
    detections.filter(({ score }) => score >= minScore),
    MAX_OVERLAP,
  )
    .filter(
      (found) =>
        !ALLOWED_IDS.has(found.classId) &&
        !SURROUNDING_IDS.has(found.classId) &&
        !isOnScreen(found) &&
        (!desk || isOnDesk(found.box, desk.box)),
    )
    .map(({ score, box }) => ({
      name: 'object',
      score,
      box: clipToImage(box),
    }));
}

/** 물건의 바닥이 책상의 위아래 사이에 있는지. 책상 밖의 바닥이나 벽에 있는 것을 뺀다. */
function isOnDesk(box: Box, desk: Box): boolean {
  const centerX = box.x + box.width / 2;
  const bottom = box.y + box.height;
  return (
    centerX >= desk.x &&
    centerX <= desk.x + desk.width &&
    bottom >= desk.y &&
    bottom <= desk.y + desk.height
  );
}
