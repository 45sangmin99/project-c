'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { decideOnPath } from './attempt-path';
import { PHONE_PATH } from './phone/phone-path';
import { PhoneAlert } from './phone-alert';
import {
  finishProctoring,
  leavePreparation,
  resumeProctoring,
  useProctoring,
  watchPhone,
} from './proctoring-session';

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
  const { prepared, active, isLoaded, streams, phone, upload } =
    useProctoring();
  const sessionId = active?.id ?? prepared?.id;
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

  const isRecording =
    active !== null && streams.screen !== null && streams.camera !== null;
  const message =
    active && !isRecording
      ? '감독 녹화가 끊겼습니다'
      : describeStatus(isRecording, upload);
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-(--z-toast) grid max-w-[calc(100vw-24px)] justify-items-end gap-2">
      {isRecording && (phone === 'lost' || phone === 'camera-off') && (
        <PhoneAlert sessionId={active.id} status={phone} />
      )}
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

function describeStatus(
  isRecording: boolean,
  { pendingCount, isRetrying }: ReturnType<typeof useProctoring>['upload'],
): string | null {
  if (isRetrying && pendingCount > 0) {
    return `감독 영상 ${pendingCount}개를 보내지 못했습니다. 다시 보내는 중입니다`;
  }
  if (isRecording) {
    return '감독 녹화 중';
  }
  return pendingCount > 0
    ? `감독 영상을 보내는 중입니다. 창을 닫지 마세요 (${pendingCount}개 남음)`
    : null;
}
