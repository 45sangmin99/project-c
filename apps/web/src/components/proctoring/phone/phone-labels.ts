/** 휴대폰 화면에 있는 버튼의 이름. 컴퓨터의 안내가 같은 이름을 가리키도록 함께 쓴다. */
export const PHONE_LABELS = {
  turnOnCamera: '카메라 켜기',
  leaveIdCard: '신분증 없이 연습하기',
  leaveDesk: '책상 확인 없이 연습하기',
  leaveSurroundings: '주변 촬영 없이 연습하기',
  leavePlacement: '배치 확인 없이 연습하기',
  confirmIdCardPutAway: '신분증을 치웠습니다',
  /** 책상을 찍기 전이면 신분증도 이 버튼으로 함께 치웠다고 확인한다. */
  confirmDeskCleared: '모두 치웠습니다',
} as const;

/** 찍으면 확인할 것이 없을 때 저절로 올라가므로 찍기 전에 알린다. */
export const UPLOAD_NOTE =
  '찍으면 바로 올라갑니다. 개인정보는 먼저 치워 주세요.';
export const CHECKING_NOTE = '화면을 닫지 말고 잠시 기다려 주세요.';
