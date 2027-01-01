import type { ProctoringFlag, RecordingChannel } from '@project-c/contracts';
import type { PlaybackRange, PlaybackScene } from '../playback';

export const CHANNEL_NAMES: Readonly<Record<RecordingChannel, string>> = {
  screen: '화면',
  camera: '웹캠과 마이크',
  phone: '휴대폰',
};

export const SCENE_NAMES: Readonly<Record<ProctoringFlag['type'], string>> = {
  'window-left': '창 이탈',
  'monitor-added': '모니터 추가',
  'no-face': '얼굴 없음',
  'multiple-faces': '두 명 이상',
  'different-face': '다른 얼굴',
  'head-turned': '고개 돌림',
  'recording-gap': '녹화 끊김',
};

/** 예: 창 이탈 반복 */
export function getSceneName({
  type,
  repeats,
}: Pick<PlaybackScene, 'type' | 'repeats'>): string {
  return repeats ? `${SCENE_NAMES[type]} 반복` : SCENE_NAMES[type];
}

/** 무엇이 기록되었는지만 적고 부정행위라고 단정하지 않는다. */
export function describeScene({
  type,
  channel,
  startMs,
  endMs,
  repeats,
}: Omit<PlaybackScene, 'key' | 'verdict'>): string {
  const length = repeats
    ? `${formatLength(endMs - startMs)} 사이에 짧게 ${repeats.length}번, 모두 ${formatLength(sumLengths(repeats))}`
    : formatLength(endMs - startMs);
  switch (type) {
    case 'window-left':
      return `${length} 동안 작업 화면을 벗어났습니다.`;
    case 'monitor-added':
      return '모니터가 더 연결되었습니다.';
    case 'no-face':
      return `${length} 동안 웹캠에 얼굴이 보이지 않았습니다.`;
    case 'multiple-faces':
      return `${length} 동안 웹캠에 두 명 이상 보였습니다. 사람이 아니라 사진이나 화면일 수 있습니다.`;
    case 'different-face':
      return `${length} 동안 웹캠의 얼굴이 시작 전 얼굴 사진과 다르게 보였습니다. 각도나 조명 때문일 수 있습니다.`;
    case 'head-turned':
      return `${length} 동안 고개를 옆으로 돌렸습니다. 무엇을 봤는지는 알 수 없습니다.`;
    case 'recording-gap':
      return `${length} 동안 ${channel ? CHANNEL_NAMES[channel] : ''} 영상이 없습니다.`;
    default:
      throw new Error(`처리하지 않은 장면: ${type satisfies never}`);
  }
}

function sumLengths(ranges: readonly PlaybackRange[]): number {
  return ranges.reduce(
    (total, { startMs, endMs }) => total + endMs - startMs,
    0,
  );
}

/** 영상을 폐기한 뒤에는 직접 보라고 하지 않는다. */
export function describeUncheckedFaces(canPlay: boolean): string {
  return canPlay
    ? '응시한 컴퓨터가 얼굴을 세지 못했습니다. 영상을 직접 봐 주세요.'
    : '응시한 컴퓨터가 얼굴을 세지 못했습니다.';
}

/** 예: 4200 → 4초, 65000 → 1분 5초 */
export function formatLength(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes > 0 && `${minutes}분`, rest > 0 && `${rest}초`]
    .filter(Boolean)
    .join(' ');
}
