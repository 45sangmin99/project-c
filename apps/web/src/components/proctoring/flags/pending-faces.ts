import type { ProctoringRecord, UncheckedFaces } from '@project-c/contracts';

/** 끝난 지 이보다 오래되었으면 얼굴을 세는 작업이 멈춘 것으로 보고 기다리지 않는다. */
const MAX_WAIT_MS = 30 * 60 * 1000;

/** 영상이 남아 있으면 나중에 얼굴을 셀 수 있는 구간인지 */
export function isPendingRange({
  status,
}: Pick<UncheckedFaces, 'status'>): boolean {
  return status === 'waiting' || status === 'delayed';
}

/** 서버가 아직 얼굴을 세고 있어 곧 장면이 늘어날 수 있는지 */
export function hasPendingFaces(
  {
    endedAt,
    uncheckedFaces,
  }: Pick<ProctoringRecord, 'endedAt' | 'uncheckedFaces'>,
  now: number,
): boolean {
  return (
    uncheckedFaces.some(isPendingRange) &&
    (endedAt === null || now - Date.parse(endedAt) < MAX_WAIT_MS)
  );
}
