import type { Landmarks } from './face-detector';

/**
 * 코가 얼굴에서 튀어나온 정도를 두 눈 사이의 거리로 나눈 값. 각도를 아는 공개 사진(Head Pose Image Database,
 * Gourier 외 2004)에 맞췄다. 고개를 45도까지 돌린 사진에서 평균 5.6도 틀렸다.
 */
const NOSE_DEPTH = 0.51;

/**
 * 고개를 옆으로 돌린 각도. 웹캠을 똑바로 보면 0이고, 코가 영상의 오른쪽으로 치우치면 양수다.
 * 고개를 돌리면 코가 두 눈의 가운데에서 벗어나고 두 눈 사이는 좁아진다. 두 눈을 잇는 방향으로만 재므로 고개를 기울이거나
 * 숙인 것은 거의 섞이지 않는다.
 */
export function getHeadYaw([left, right, nose]: Landmarks): number | null {
  const acrossX = right.x - left.x;
  const acrossY = right.y - left.y;
  const squaredDistance = acrossX ** 2 + acrossY ** 2;
  if (squaredDistance === 0) {
    return null;
  }
  const offset =
    ((nose.x - (left.x + right.x) / 2) * acrossX +
      (nose.y - (left.y + right.y) / 2) * acrossY) /
    squaredDistance;
  const degrees = (Math.atan(offset / NOSE_DEPTH) * 180) / Math.PI;
  // -0은 JSON에서 0이 되므로 처음부터 0으로 맞춘다.
  return Math.round(degrees) + 0;
}
