import type { ProctoringPhotos } from '@project-c/contracts';
import {
  hasClearedDesk,
  hasFinishedDesk,
} from '../proctoring/desk/preparation-progress';
import { PHONE_LABELS } from '../proctoring/phone/phone-labels';

/** 책상과 주변을 찍는 동안 휴대폰에서 다음에 할 일 */
export function describeNextStep(found: ProctoringPhotos | null): string {
  if (!hasClearedDesk(found)) {
    return `책상을 치운 다음 휴대폰에서 ‘${PHONE_LABELS.confirmDeskCleared}’를 눌러 주세요.`;
  }
  return hasFinishedDesk(found)
    ? '휴대폰으로 방을 한 바퀴 찍어 주세요. 치울 것이 있으면 휴대폰에 표시됩니다.'
    : '휴대폰으로 책상 사진을 찍어 주세요. 치울 것이 있으면 휴대폰에 표시됩니다.';
}
