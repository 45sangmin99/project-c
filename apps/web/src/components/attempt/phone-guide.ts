import { PHONE_LABELS } from '../proctoring/phone/phone-labels';

/** uploaded: 올렸다, skipped: 연습에서 컴퓨터의 버튼으로 건너뛰었다 */
export type IdCardProgress = 'waiting' | 'uploaded' | 'skipped';

/**
 * 연결한 휴대폰이 촬영하고 있지 않을 때 휴대폰에서 누를 버튼. 신분증을 꺼냈으면 치웠다고 누르기 전에는
 * 촬영하지 않는다. 그때 휴대폰 화면에 실제로 있는 버튼만 안내한다.
 */
export function describePhoneWait(idCard: IdCardProgress): string {
  const { turnOnCamera, leaveIdCard } = PHONE_LABELS;
  const putAway = `‘${PHONE_LABELS.confirmIdCardPutAway}’나 ‘${PHONE_LABELS.confirmDeskCleared}’`;
  switch (idCard) {
    case 'waiting':
      return `휴대폰 화면에서 ‘${turnOnCamera}’를 눌러 주세요.`;
    case 'uploaded':
      return `신분증을 치우고 휴대폰 화면에서 ${putAway}를 눌러 주세요. 카메라가 꺼져 있으면 ‘${turnOnCamera}’를 눌러 주세요.`;
    case 'skipped':
      return `휴대폰 화면에서 신분증을 찍고 있었으면 ‘${leaveIdCard}’를 누르고, 신분증을 치운 다음 ${putAway}를 눌러 주세요. 카메라가 꺼져 있으면 ‘${turnOnCamera}’를 눌러 주세요.`;
    default:
      throw new Error(`처리하지 않은 상태: ${idCard satisfies never}`);
  }
}
