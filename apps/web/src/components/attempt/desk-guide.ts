import type { ProctoringPhotos } from '@project-c/contracts';
import {
  findPhoto,
  hasClearedDesk,
} from '../proctoring/desk/preparation-progress';
import { PHONE_LABELS } from '../proctoring/phone/phone-labels';

/** 책상을 치우고 찍는 동안 휴대폰에서 다음에 할 일 */
export function describeNextStep(found: ProctoringPhotos | null): string {
  if (!hasClearedDesk(found)) {
    return `책상을 치운 다음 휴대폰에서 ‘${PHONE_LABELS.confirmDeskCleared}’를 눌러 주세요.`;
  }
  const check = findPhoto(found, 'desk')?.check;
  if (!check) {
    return '휴대폰으로 책상 사진을 찍어 주세요.';
  }
  // 찍은 사진은 휴대폰의 화면에만 있다. 새로고침하거나 휴대폰을 바꿨으면 찍는 화면으로 돌아가 있다.
  const retake =
    '휴대폰에 사진을 찍는 화면이 나와 있으면 책상을 다시 찍어 주세요.';
  return check.objects.length > 0
    ? `책상에서 물건 ${check.objects.length}개를 찾았습니다. 휴대폰 화면에 나온 대로 치우거나 답해 주세요. ${retake}`
    : `휴대폰 화면에 나온 결과를 확인해 주세요. ${retake}`;
}
