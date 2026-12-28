import type { PhotoKind, ProctoringPhotos } from '@project-c/contracts';
import { useCallback, useEffect, useState } from 'react';
import { findPhotos } from './photo-api';

/** 휴대폰에서 찍은 것과 서버가 확인한 결과를 다시 묻는 간격 */
const CHECK_MS = 2000;

interface OwnPhotos {
  /** 올린 사진의 ID. 아직 모르거나 올리지 않았으면 undefined다. */
  readonly ids: Readonly<Partial<Record<PhotoKind, string>>>;
  /** 아직 모르면 null이다. */
  readonly found: ProctoringPhotos | null;
  /** 이 컴퓨터에서 사진을 올린 다음에 부른다. */
  readonly refresh: () => Promise<ProctoringPhotos>;
}

const NO_PHOTOS: OwnPhotos['ids'] = {};

/** 준비하는 감독에 올린 사진. 새로고침해도 서버에 있는 것으로 이어진다. */
export function useOwnPhotos(sessionId: string | undefined): OwnPhotos {
  const [found, setFound] = useState<ProctoringPhotos | null>(null);

  const refresh = useCallback(async () => {
    if (sessionId === undefined) {
      throw new Error('감독을 준비하지 않고 사진을 찾았습니다.');
    }
    const photos = await findPhotos('computer', sessionId);
    setFound(photos);
    return photos;
  }, [sessionId]);

  // 휴대폰에서 언제든 다시 찍을 수 있으므로 준비하는 동안 계속 묻는다.
  useEffect(() => {
    if (sessionId === undefined) {
      return;
    }
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function check(): void {
      refresh()
        // 네트워크가 끊기면 알 수 없다. 마지막 상태를 두고 다시 묻는다.
        .catch(() => undefined)
        .finally(() => {
          if (isCurrent) {
            timer = setTimeout(check, CHECK_MS);
          }
        });
    }
    check();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [sessionId, refresh]);

  // 앞서 준비하던 감독의 사진을 새 감독의 것으로 보지 않는다.
  const current = found?.sessionId === sessionId ? found : null;
  const ids = current
    ? Object.fromEntries(current.photos.map(({ kind, id }) => [kind, id]))
    : NO_PHOTOS;
  return { ids, found: current, refresh };
}
