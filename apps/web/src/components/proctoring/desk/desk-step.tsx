'use client';

import type { ProctoringPhotos } from '@project-c/contracts';
import type { ReactNode } from 'react';
import { Button } from '../../ui/button';
import { DeskClear } from './desk-clear';
import { DeskPhoto } from './desk-photo';
import { hasClearedDesk } from './preparation-progress';
import { useRaisedResolution } from './step-camera';

interface DeskStepProps {
  readonly sessionId: string;
  /** 연습이면 찍은 것이 이 휴대폰을 떠나지 않는다. */
  readonly isPractice: boolean;
  /** 카메라를 다시 여는 동안에는 null이다. */
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly photos: ProctoringPhotos | null;
  readonly cameraControls: ReactNode;
  /** 마치지 않고 넘어갈 수 있을 때만 넣는다. */
  readonly leaveLabel: string | null;
  /** 신분증을 꺼내고 아직 치웠다고 하지 않았는지 */
  readonly isIdCardOut: boolean;
  readonly onIdCardPutAway: () => void;
  readonly onLeave: () => void;
  /** 서버에 있는 것이 바뀌었을 때 부른다. */
  readonly onChanged: () => Promise<void>;
}

/** 책상을 치운 다음 사진을 찍는다. 신분증이 찍히지 않도록, 꺼냈으면 다시 찍으러 왔을 때도 치웠는지부터 묻는다. */
export function DeskStep({
  sessionId,
  isPractice,
  stream,
  isCameraLive,
  photos,
  cameraControls,
  leaveLabel,
  isIdCardOut,
  onIdCardPutAway,
  onLeave,
  onChanged,
}: DeskStepProps) {
  useRaisedResolution(stream);

  const controls = (
    <>
      {cameraControls}
      {leaveLabel !== null && (
        <Button size="large" onClick={onLeave}>
          {leaveLabel}
        </Button>
      )}
    </>
  );
  if (isIdCardOut || !hasClearedDesk(photos)) {
    return (
      <>
        <DeskClear
          sessionId={sessionId}
          isIdCardOut={isIdCardOut}
          onIdCardPutAway={onIdCardPutAway}
          onCleared={onChanged}
        />
        {leaveLabel !== null && (
          <Button size="large" className="mt-2.5 w-full" onClick={onLeave}>
            {leaveLabel}
          </Button>
        )}
      </>
    );
  }
  return (
    <DeskPhoto
      sessionId={sessionId}
      isPractice={isPractice}
      stream={stream}
      isCameraLive={isCameraLive}
      controls={controls}
      onAccepted={onChanged}
    />
  );
}
