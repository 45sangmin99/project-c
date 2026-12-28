import {
  ID_CARD_LAYOUTS,
  type IdCardKind,
  type Size,
} from '../identity/id-card-layout';
import type { Face } from './face-detector';

const KINDS: readonly IdCardKind[] = ['resident', 'driver'];
/** 사진 자리의 한가운데에서 얼굴이 벗어날 수 있는 정도. 카드의 가로와 세로에 대한 비율이다. */
const MAX_OFFSET_X = 0.04;
const MAX_OFFSET_Y = 0.1;
/** 두 눈을 이은 선의 기울기. 약 14도 */
const MAX_EYE_SLOPE = 0.25;

/**
 * 반듯하게 편 카드의 어디에 얼굴이 있는지로 종류를 구별한다. 주민등록증은 오른쪽, 운전면허증은 왼쪽에 사진이 있다.
 * 얼굴이 사진 자리에 없거나 거꾸로면 카드를 잘못 찾은 것으로 보고 null을 돌려준다.
 */
export function findCardKind(
  { box, landmarks }: Face,
  card: Size,
): IdCardKind | null {
  const [leftEye, rightEye, , leftMouth, rightMouth] = landmarks;
  const isUpright =
    rightEye.x > leftEye.x &&
    Math.abs(rightEye.y - leftEye.y) <
      (rightEye.x - leftEye.x) * MAX_EYE_SLOPE &&
    leftMouth.y + rightMouth.y > leftEye.y + rightEye.y;
  if (!isUpright) {
    return null;
  }
  const x = (box.x + box.width / 2) / card.width;
  const y = (box.y + box.height / 2) / card.height;
  return (
    KINDS.find((kind) => {
      const { portrait } = ID_CARD_LAYOUTS[kind];
      return (
        Math.abs(x - portrait.x - portrait.width / 2) < MAX_OFFSET_X &&
        Math.abs(y - portrait.y - portrait.height / 2) < MAX_OFFSET_Y
      );
    }) ?? null
  );
}
