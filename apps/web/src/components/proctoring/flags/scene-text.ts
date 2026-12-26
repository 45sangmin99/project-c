import type {
  ProctoringFlag,
  RecordingChannel,
  UncheckedFaces,
} from '@project-c/contracts';
import type { PlaybackScene } from '../playback';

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
  'recording-gap': '녹화 끊김',
};

/** 무엇이 기록되었는지만 적고 부정행위라고 단정하지 않는다. */
export function describeScene({
  type,
  channel,
  startMs,
  endMs,
}: Omit<PlaybackScene, 'key' | 'verdict'>): string {
  const length = formatLength(endMs - startMs);
  switch (type) {
    case 'window-left':
      return `${length} 동안 작업 화면을 벗어났습니다.`;
    case 'monitor-added':
      return '모니터가 더 연결되었습니다.';
    case 'no-face':
      return `${length} 동안 웹캠에 얼굴이 보이지 않았습니다.`;
    case 'multiple-faces':
      return `${length} 동안 웹캠에 두 명 이상 보였습니다. 사람이 아니라 사진이나 화면일 수 있습니다.`;
    case 'recording-gap':
      return `${length} 동안 ${channel ? CHANNEL_NAMES[channel] : ''} 영상이 없습니다.`;
    default:
      throw new Error(`처리하지 않은 장면: ${type satisfies never}`);
  }
}

/** 기다리면 되는 구간, 담당자가 직접 봐야 하는 구간, 더 확인할 수 없는 구간을 구별한다. */
export const UNCHECKED_TEXTS: Readonly<
  Record<
    UncheckedFaces['status'],
    { readonly name: string; readonly description: string }
  >
> = {
  waiting: {
    name: '확인 대기 중',
    description: '차례가 되면 자동으로 확인합니다. 잠시 기다려 주세요.',
  },
  delayed: {
    name: '확인하지 못함',
    description:
      '영상이 올라온 지 2분이 넘었지만 확인하지 못했습니다. 서버가 얼굴을 세지 못하는 상태일 수 있습니다.',
  },
  failed: {
    name: '확인하지 못함',
    description:
      '영상을 읽지 못해 자동으로 확인할 수 없습니다. 영상을 직접 봐 주세요.',
  },
  discarded: {
    name: '폐기해서 확인하지 못함',
    description: '얼굴을 세기 전에 영상을 폐기했습니다.',
  },
};

/** 영상을 폐기한 뒤에는 직접 보라고 하지 않는다. */
export const DISCARDED_FAILURE_TEXT = {
  name: UNCHECKED_TEXTS.failed.name,
  description: '영상을 읽지 못해 자동으로 확인하지 못했습니다.',
} as const;

/** 예: 4200 → 4초, 65000 → 1분 5초 */
export function formatLength(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes > 0 && `${minutes}분`, rest > 0 && `${rest}초`]
    .filter(Boolean)
    .join(' ');
}
