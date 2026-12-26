'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { decideOnPath } from './attempt-path';
import { NoticeList } from './flags/notice-list';
import { useEventTracking } from './flags/use-event-tracking';
import { useFaceNotices } from './flags/use-face-notices';
import { PHONE_PATH } from './phone/phone-path';
import {
  finishProctoring,
  leavePreparation,
  resumeProctoring,
  useProctoring,
  watchPhone,
} from './proctoring-session';
import { describeUpload } from './upload-message';

/** 맨 위 레이아웃에 한 번만 둔다. */
export function ProctoringRuntime() {
  const pathname = usePathname();
  // 휴대폰 화면은 자기 영상을 스스로 녹화하고 보낸다.
  return pathname === PHONE_PATH ? null : (
    <ComputerRuntime pathname={pathname} />
  );
}

interface ComputerRuntimeProps {
  readonly pathname: string;
}

/** 어느 화면에서든 녹화와 전송을 이어 가고 상태를 알린다. */
function ComputerRuntime({ pathname }: ComputerRuntimeProps) {
  const { prepared, active, isLoaded, streams, upload, notices } =
    useProctoring();
  // 다른 시험을 끝내지 않고 준비하고 있으면 새로 연결할 휴대폰을 본다.
  const watched = pathname.endsWith('/prepare')
    ? (prepared ?? active)
    : (active ?? prepared);
  const sessionId = watched?.id;
  const isUnsafeToClose = active !== null || !upload.isComplete;

  useEffect(resumeProctoring, []);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }
    const decision = decideOnPath(pathname, active);
    if (decision === 'finish') {
      finishProctoring().catch(reportError);
    } else if (decision === 'release') {
      leavePreparation();
    }
  }, [pathname, prepared, active, isLoaded]);

  useEffect(
    () => (sessionId === undefined ? undefined : watchPhone(sessionId)),
    [sessionId],
  );

  useEventTracking(active !== null, streams);
  useFaceNotices(active?.id);

  useEffect(() => {
    if (!isUnsafeToClose) {
      return;
    }
    function askBeforeLeaving(event: BeforeUnloadEvent): void {
      event.preventDefault();
    }
    addEventListener('beforeunload', askBeforeLeaving);
    return () => removeEventListener('beforeunload', askBeforeLeaving);
  }, [isUnsafeToClose]);

  // ProctoringGate가 있는 화면에서는 답을 덮지 않도록 맨 위의 NoticeBar가 알린다.
  const hasNoticeBar = /\/(solve|questions)$/.test(pathname);
  const isRecording =
    active !== null && streams.screen !== null && streams.camera !== null;
  const message =
    active && !isRecording
      ? '감독 녹화가 끊겼습니다'
      : describeUpload(isRecording, upload);
  // 풀이 화면의 편집기에 걸치지 않도록 맨 아래 줄 높이 안에 둔다.
  return (
    <div className="pointer-events-none fixed right-3 bottom-0.5 z-(--z-toast) grid justify-items-end gap-2">
      {!hasNoticeBar && <NoticeList notices={notices} />}
      <div role="status">
        {message && (
          <p className="text-caption flex items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 font-medium text-ink">
            <span
              aria-hidden="true"
              className={joinClassNames(
                'size-2 rounded-round',
                isRecording ? 'bg-red' : 'bg-blue',
              )}
            />
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
