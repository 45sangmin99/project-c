import {
  MAX_WINDOW_LEFT_MS,
  type ProctoringEvent,
  type ProctoringFlag,
} from '@project-c/contracts';

export const NOTICE_MS = 8000;

export interface Notice {
  /** 같은 종류의 알림은 하나만 띄운다. */
  readonly id: ProctoringFlag['type'];
  readonly message: string;
}

/** 창 이탈은 돌아왔을 때, 모니터는 연결했을 때 알린다. 알릴 것이 아니면 null을 돌려준다. */
export function createEventNotice({
  type,
  startedAt,
  endedAt,
}: ProctoringEvent): Notice | null {
  if (type === 'monitor-added') {
    return endedAt === null
      ? {
          id: type,
          message:
            '모니터가 더 연결된 것 같습니다. 한 대만 남기고 연결을 끊어 주세요.',
        }
      : null;
  }
  const durationMs =
    endedAt === null ? 0 : Date.parse(endedAt) - Date.parse(startedAt);
  return durationMs > MAX_WINDOW_LEFT_MS
    ? {
        id: type,
        message: `작업 화면을 ${Math.round(durationMs / 1000)}초 동안 벗어났습니다. 끝날 때까지 이 화면에서 풀어 주세요.`,
      }
    : null;
}

const FACE_MESSAGES = {
  'no-face': '얼굴이 보이지 않습니다. 카메라에 얼굴이 나오는지 확인해 주세요.',
  'multiple-faces':
    '카메라에 두 명 이상 보인 것 같습니다. 뒤에 다른 사람이나 사진, 화면이 있는지 확인해 주세요.',
  'different-face':
    '시작 전에 찍은 얼굴 사진과 다르게 보입니다. 얼굴이 정면으로 밝게 나오는지 확인해 주세요.',
  'head-turned':
    '고개를 옆으로 돌리고 있습니다. 시험에서는 알리지 않고 담당자에게 표시합니다.',
} as const;

export function createFaceNotice(type: keyof typeof FACE_MESSAGES): Notice {
  return { id: type, message: FACE_MESSAGES[type] };
}
