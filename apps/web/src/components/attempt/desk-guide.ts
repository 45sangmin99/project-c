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
  return check.objects.length > 0
    ? `찾은 물건: ${listObjectNames(check.objects)}. 휴대폰에서 치우고 다시 찍거나, 없는 물건이라고 골라 주세요.`
    : '휴대폰에서 결과를 확인하고 ‘다음으로’를 눌러 주세요.';
}
