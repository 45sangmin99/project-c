import type { VisionTask } from '../vision/phone-vision';
import type { PhoneState } from './phone-session';

/**
 * 휴대폰 화면에 보여 줄 단계. 시작하기 전에 할 일은 id-card부터 waiting까지 순서대로 한다.
 * - unsupported: 카메라를 쓸 수 없는 브라우저
 * - no-code: QR 코드 없이 열었거나, 이미 쓴 코드
 * - replaced: 다른 휴대폰을 연결했다. 그 전에 찍은 영상은 계속 보낸다
 * - revoked: 연습을 마쳤거나 응시 준비를 취소해 감독이 지워졌다
 * - recording: 시험을 보는 옆모습을 찍는다. 연습에서는 녹화하지 않는다
 * - id-card: 신분증을 찍고 가린다. 시작한 뒤에 연결하면 나오지 않는다
 * - id-card-out: 신분증을 꺼낸 뒤 아직 치웠다고 하지 않았다. 시험이 시작되어도 녹화하지 않는다
 * - desk: 책상을 치우고 사진을 찍는다. 신분증을 꺼낸 채로 오면 책상과 함께 치웠는지 먼저 묻는다
 * - surroundings: 방을 둘러보며 찍는다
 * - placement: 휴대폰을 옆에 세우고 자리를 맞춘다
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
  | 'desk'
  | 'surroundings'
  | 'placement'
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
    | 'isDeskOpen'
    | 'isSurroundingsOpen'
    | 'isPlacementOpen'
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
  const hasCamera = stream !== null || state.isCameraOpening;
  if (state.isIdCardOpen && hasCamera) {
    return 'id-card';
  }
  if (state.isDeskOpen && !state.isIdCardOpen && hasCamera) {
    return 'desk';
  }
  if (state.isIdCardOut && !state.isIdCardOpen && state.idCard !== 'unknown') {
    return 'id-card-out';
  }
  if (state.isSurroundingsOpen && hasCamera) {
    return 'surroundings';
  }
  if (state.isPlacementOpen && hasCamera) {
    return 'placement';
  }
  if (!stream) {
    return 'camera';
  }
  return state.idCard === 'unknown' ? 'connecting' : 'waiting';
}

/**
 * 이 단계에서 카메라를 쓰는 방법. 상관없는 단계면 null이다.
 * - around: 휴대폰을 들고 신분증, 책상, 주변을 비춘다
 * - self: 휴대폰을 세우고 자기 모습을 찍는다
 */
export function getCameraUse(phase: PhonePhase): 'around' | 'self' | null {
  switch (phase) {
    case 'id-card':
    case 'desk':
    case 'surroundings':
      return 'around';
    case 'placement':
    case 'waiting':
    case 'recording':
      return 'self';
    default:
      return null;
  }
}

/** 이 단계와 바로 다음 단계에서 찍을 사진을 확인할 모델. 필요 없으면 null이다. */
export function getVisionTask(
  phase: PhonePhase,
  { idCard }: Pick<PhoneState, 'idCard'>,
): VisionTask | null {
  switch (phase) {
    case 'camera':
      return idCard === 'missing' ? 'faces' : null;
    case 'id-card':
      return 'faces';
    case 'id-card-out':
    case 'desk':
    case 'surroundings':
    case 'placement':
      return 'objects';
    default:
      return null;
  }
}

/** 마지막 조각과, 새로고침하기 전에 남은 조각까지 서버가 모두 받았는지 */
export function hasSentAll({
  isFinished,
  isResumed,
  upload,
}: Pick<PhoneState, 'isFinished' | 'isResumed' | 'upload'>): boolean {
  return isFinished && isResumed && upload.isComplete;
}
