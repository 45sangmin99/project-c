import type { ProctoringPhotos } from '@project-c/contracts';
import { listObjectNames } from '../proctoring/desk/desk-labels';
import {
  describeChecking,
  findPhoto,
  hasFinishedChecklist,
  isChecking,
} from '../proctoring/desk/preparation-progress';

/** 책상을 정리하는 동안 휴대폰에서 다음에 할 일 */
export function describeNextStep(found: ProctoringPhotos | null): string {
  if (!hasFinishedChecklist(found)) {
    return '휴대폰에서 치운 물건을 하나씩 확인해 주세요.';
  }
  if (!findPhoto(found, 'surroundings')) {
    return '휴대폰으로 책상과 주변을 찍어 주세요.';
  }
  const check = findPhoto(found, 'desk')?.check;
  if (!check) {
    return '휴대폰으로 책상 사진을 찍어 주세요.';
  }
  if (isChecking(check)) {
    return describeChecking(check);
  }
  // 찍은 사진은 휴대폰의 화면에만 있다. 새로고침하거나 휴대폰을 바꿨으면 찍는 화면으로 돌아가 있다.
  const retake =
    '휴대폰에 사진을 찍는 화면이 나와 있으면 책상을 다시 찍어 주세요.';
  return check.objects.length > 0
    ? `찾은 물건: ${listObjectNames(check.objects)}. 휴대폰 화면에 나온 대로 치우거나 답해 주세요. ${retake}`
    : `휴대폰 화면에 나온 결과를 확인해 주세요. ${retake}`;
}
