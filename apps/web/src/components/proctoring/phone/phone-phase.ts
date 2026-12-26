import type { PhoneState } from './phone-session';

/**
 * 휴대폰 화면에 보여 줄 단계. 시작하기 전에 할 일을 더하려면 id-card와 waiting 사이에 넣는다.
 * - unsupported: 카메라를 쓸 수 없는 브라우저
 * - no-code: QR 코드 없이 열었거나, 이미 쓴 코드
 * - replaced: 다른 휴대폰을 연결했다. 그 전에 찍은 영상은 계속 보낸다
 * - revoked: 응시 준비를 취소했거나 감독이 지워졌다
 * - id-card: 신분증을 찍고 가린다. 시작한 뒤에 연결하면 나오지 않는다
 * - id-card-out: 신분증을 꺼낸 뒤 아직 치웠다고 하지 않았다. 시험이 시작되어도 녹화하지 않는다
 * - sending: 촬영을 마치고 남은 영상을 보내는 중
 */
export type PhonePhase =
  | 'unsupported'
  | 'no-code'
  | 'unreachable'
  | 'connecting'
  | 'replaced'
  | 'revoked'
  | 'camera'
  | 'id-card'
  | 'id-card-out'
  | 'waiting'
  | 'recording'
  | 'sending'
  | 'done';

export function getPhonePhase(
  state: Pick<
    PhoneState,
    | 'link'
    | 'session'
    | 'stream'
    | 'isCameraOpening'
    | 'idCard'
    | 'isIdCardOpen'
    | 'isIdCardOut'
    | 'isFinished'
    | 'isResumed'
    | 'upload'
  >,
): PhonePhase {
  const { link, session, stream } = state;
  if (link !== 'connected') {
    return link;
  }
  if (!session) {
    return 'connecting';
  }
  if (session.endedAt !== null) {
    return hasSentAll(state) ? 'done' : 'sending';
  }
  if (session.startedAt !== null) {
    if (state.isIdCardOut) {
      return 'id-card-out';
    }
    return stream ? 'recording' : 'camera';
  }
  // 앞뒤 카메라를 바꾸는 동안에도 고른 신분증과 찍은 사진을 잃지 않게 한다.
  if (state.isIdCardOpen && (stream || state.isCameraOpening)) {
    return 'id-card';
  }
  if (state.isIdCardOut && !state.isIdCardOpen && state.idCard !== 'unknown') {
    return 'id-card-out';
  }
  if (!stream) {
    return 'camera';
  }
  return state.idCard === 'unknown' ? 'connecting' : 'waiting';
}

/** 마지막 조각과, 새로고침하기 전에 남은 조각까지 서버가 모두 받았는지 */
export function hasSentAll({
  isFinished,
  isResumed,
  upload,
}: Pick<PhoneState, 'isFinished' | 'isResumed' | 'upload'>): boolean {
  return isFinished && isResumed && upload.isComplete;
}
