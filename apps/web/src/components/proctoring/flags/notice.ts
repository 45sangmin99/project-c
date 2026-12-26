import {
  MAX_WINDOW_LEFT_MS,
  type ProctoringEvent,
  type ProctoringFlag,
} from '@project-c/contracts';

export const NOTICE_MS = 8000;
/** 다음 조각의 결과가 올 때까지 이어, 자리를 비운 사이에 떴다가 사라지지 않게 한다. */
export const FACE_NOTICE_MS = 20_000;
/** 분석이 밀려 이보다 늦게 안 장면은 알리지 않는다. 응시자가 무엇을 말하는지 알 수 없다. */
const MAX_NOTICE_DELAY_MS = 60_000;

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
  'no-face':
    '얼굴이 보이지 않았습니다. 카메라에 얼굴이 나오는지 확인해 주세요.',
  'multiple-faces':
    '카메라에 두 명 이상 보인 것 같습니다. 뒤에 다른 사람이나 사진, 화면이 있는지 확인해 주세요.',
} as const;

/** 알림마다 마지막으로 알린 장면이 끝난 시각 */
export type NoticedEnds = ReadonlyMap<Notice['id'], number>;

/** 새로 생겼거나 더 길어진 장면을 알린다. 이미 알린 장면은 다시 알리지 않는다. */
export function pickFaceNotices(
  flags: readonly ProctoringFlag[],
  noticedEnds: NoticedEnds,
  now: number,
): { readonly notices: Notice[]; readonly noticedEnds: NoticedEnds } {
  const nextEnds = new Map(noticedEnds);
  const notices = new Map<Notice['id'], Notice>();
  for (const { type, endedAt } of flags) {
    const endMs = Date.parse(endedAt);
    if (type !== 'no-face' && type !== 'multiple-faces') {
      continue;
    }
    if (endMs <= (nextEnds.get(type) ?? 0)) {
      continue;
    }
    nextEnds.set(type, endMs);
    if (now - endMs <= MAX_NOTICE_DELAY_MS) {
      notices.set(type, { id: type, message: FACE_MESSAGES[type] });
    }
  }
  return { notices: [...notices.values()], noticedEnds: nextEnds };
}
