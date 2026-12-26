import type { ProctoringRecord } from '@project-c/contracts';

/** 끝난 지 이보다 오래되었으면 얼굴을 세는 작업이 멈춘 것으로 보고 기다리지 않는다. */
const MAX_WAIT_MS = 30 * 60 * 1000;

/** 서버가 아직 얼굴을 세고 있어 곧 장면이 늘어날 수 있는지 */
export function hasPendingFaces(
  {
    endedAt,
    uncheckedFaces,
  }: Pick<ProctoringRecord, 'endedAt' | 'uncheckedFaces'>,
  now: number,
): boolean {
  return (
    uncheckedFaces.some(
      ({ status }) => status === 'waiting' || status === 'delayed',
    ) &&
    (endedAt === null || now - Date.parse(endedAt) < MAX_WAIT_MS)
  );
}
