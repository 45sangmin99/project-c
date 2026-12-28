/** 휴대폰에서 여는 화면의 주소 */
export const PHONE_PATH = '/phone';

/** 토큰을 # 뒤에 넣으면 브라우저가 서버로 보내지 않아 서버 기록에 남지 않는다. */
export function createPhoneUrl(origin: string, token: string): string {
  return `${origin}${PHONE_PATH}#${token}`;
}
