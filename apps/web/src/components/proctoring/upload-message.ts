import type { UploadStatus } from './segment-uploader';

/** 감독 화면 구석에 보여 줄 문구. 알릴 것이 없으면 null을 돌려준다. */
export function describeUpload(
  isRecording: boolean,
  { pendingCount, isRetrying }: UploadStatus,
): string | null {
  if (isRetrying && pendingCount > 0) {
    // 저장 공간이 부족하면 영상이 메모리에만 있어, 녹화가 끝났어도 창을 닫으면 사라진다.
    return isRecording
      ? `감독 영상 ${pendingCount}개를 보내지 못했습니다. 다시 보내는 중입니다`
      : `보내지 못한 감독 영상이 ${pendingCount}개 있습니다. 창을 닫지 마세요`;
  }
  if (isRecording) {
    return '감독 녹화 중';
  }
  return pendingCount > 0
    ? `감독 영상을 보내는 중입니다. 창을 닫지 마세요 (${pendingCount}개 남음)`
    : null;
}
