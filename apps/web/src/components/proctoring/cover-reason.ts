import type { ComputerChannel, ProctoringMode } from '@project-c/contracts';

/**
 * disconnected가 아닌 것은 기업 시험에서만 가린다. 연습에서는 알리기만 한다.
 * - disconnected: 화면 공유나 웹캠이 끊겨 녹화하지 못한다
 * - extra-monitor: 모니터를 더 연결했다
 * - not-fullscreen: 전체 화면이 아니다
 * - face-away: 웹캠에 얼굴이 보이지 않는다
 */
export type CoverReason =
  'disconnected' | 'extra-monitor' | 'not-fullscreen' | 'face-away';

interface CoverConditions {
  readonly active: { readonly mode: ProctoringMode } | null;
  readonly streams: Readonly<Record<ComputerChannel, MediaStream | null>>;
  readonly hasExtraMonitor: boolean;
  readonly isFullscreen: boolean;
  readonly isFaceAway: boolean;
}

/** 작업 화면을 가려야 하는 까닭. 여럿이면 먼저 풀어야 하는 것이고, 가리지 않으면 null이다. */
export function findCoverReason({
  active,
  streams,
  hasExtraMonitor,
  isFullscreen,
  isFaceAway,
}: CoverConditions): CoverReason | null {
  if (!active) {
    return null;
  }
  if (!streams.screen || !streams.camera) {
    return 'disconnected';
  }
  if (active.mode !== 'exam') {
    return null;
  }
  if (hasExtraMonitor) {
    return 'extra-monitor';
  }
  if (!isFullscreen) {
    return 'not-fullscreen';
  }
  return isFaceAway ? 'face-away' : null;
}
