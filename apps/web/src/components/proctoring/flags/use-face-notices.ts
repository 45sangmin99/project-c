import { useEffect } from 'react';
import { findFaceFlags } from '../proctoring-api';
import { getAttemptNow, showNotice } from '../proctoring-session';
import { FACE_NOTICE_MS, type NoticedEnds, pickFaceNotices } from './notice';

const CHECK_MS = 3000;

/** 서버가 웹캠 영상에서 찾은 장면을 응시자에게 알린다. */
export function useFaceNotices(sessionId: string | undefined): void {
  useEffect(() => {
    if (sessionId === undefined) {
      return;
    }
    let isWatching = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let noticedEnds: NoticedEnds = new Map();

    async function check(id: string): Promise<void> {
      // 네트워크가 끊기면 알릴 수 없다. 돌아오면 최근 장면부터 알린다.
      const flags = await findFaceFlags(id).catch(() => []);
      const now = getAttemptNow();
      if (!isWatching || now === null) {
        return;
      }
      const picked = pickFaceNotices(flags, noticedEnds, now);
      noticedEnds = picked.noticedEnds;
      picked.notices.forEach((notice) => showNotice(notice, FACE_NOTICE_MS));
      timer = setTimeout(() => {
        check(id).catch(reportError);
      }, CHECK_MS);
    }

    check(sessionId).catch(reportError);
    return () => {
      isWatching = false;
      clearTimeout(timer);
    };
  }, [sessionId]);
}
