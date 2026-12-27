import type { ComputerChannel, ProctoringMode } from '@project-c/contracts';

/**
 * - disconnected: 화면 공유나 웹캠이 끊겨 녹화하지 못한다
 * - extra-monitor: 기업 시험을 보는 중에 모니터를 더 연결했다. 연습에서는 알리기만 한다
 */
export type CoverReason = 'disconnected' | 'extra-monitor';

interface CoverConditions {
  readonly active: { readonly mode: ProctoringMode } | null;
  readonly streams: Readonly<Record<ComputerChannel, MediaStream | null>>;
  readonly hasExtraMonitor: boolean;
}

/** 작업 화면을 가려야 하는 까닭. 가리지 않으면 null이다. */
export function findCoverReason({
  active,
  streams,
  hasExtraMonitor,
}: CoverConditions): CoverReason | null {
  if (!active) {
    return null;
  }
  if (!streams.screen || !streams.camera) {
    return 'disconnected';
  }
  return active.mode === 'exam' && hasExtraMonitor ? 'extra-monitor' : null;
}
