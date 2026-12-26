import type { PhoneState } from './phone-session';

/**
 * 휴대폰 화면에 보여 줄 단계. 시작하기 전에 할 일을 더하려면 camera와 waiting 사이에 넣는다.
 * - unsupported: 카메라를 쓸 수 없는 브라우저
 * - no-code: QR 코드 없이 열었거나, 이미 쓴 코드
 * - replaced: 다른 휴대폰을 연결했다. 그 전에 찍은 영상은 계속 보낸다
 * - revoked: 응시 준비를 취소했거나 감독이 지워졌다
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
  | 'waiting'
  | 'recording'
  | 'sending'
  | 'done';

export function getPhonePhase(
  state: Pick<
    PhoneState,
    'link' | 'session' | 'stream' | 'isFinished' | 'isResumed' | 'upload'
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
  if (!stream) {
    return 'camera';
  }
  return session.startedAt === null ? 'waiting' : 'recording';
}

/** 마지막 조각과, 새로고침하기 전에 남은 조각까지 서버가 모두 받았는지 */
export function hasSentAll({
  isFinished,
  isResumed,
  upload,
}: Pick<PhoneState, 'isFinished' | 'isResumed' | 'upload'>): boolean {
  return isFinished && isResumed && upload.isComplete;
}
