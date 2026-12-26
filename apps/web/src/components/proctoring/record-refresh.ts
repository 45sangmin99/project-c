import type { ProctoringRecord } from '@project-c/contracts';

export const RECORD_REFRESH_MS = 10_000;
/** 끝난 지 이보다 오래되면 더 올 영상이 없다고 본다. */
const LATE_UPLOAD_MS = 30 * 60 * 1000;

/**
 * 끊겼던 휴대폰이나 컴퓨터가 돌아와 빈 구간의 영상을 보낼 수 있으면 기록을 다시 읽는다.
 * 폐기하는 중이면 다 지울 때까지 다시 읽고, 폐기한 뒤에는 더 올 영상이 없다.
 */
export function canRecordGrow(
  {
    endedAt,
    gaps,
    files,
  }: Pick<ProctoringRecord, 'endedAt' | 'gaps' | 'files'>,
  now: number,
): boolean {
  if (files.status !== 'kept') {
    return files.status === 'deleting';
  }
  if (endedAt === null) {
    return true;
  }
  return gaps.length > 0 && now - Date.parse(endedAt) < LATE_UPLOAD_MS;
}
