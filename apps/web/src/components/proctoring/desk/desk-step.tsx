'use client';

import type { ProctoringPhotos } from '@project-c/contracts';
import { useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { DeskChecklist } from './desk-checklist';
import { DeskPhoto } from './desk-photo';
import { DeskResult } from './desk-result';
import {
  findPhoto,
  hasFinishedChecklist,
  hasFinishedDesk,
  isChecking,
} from './preparation-progress';
import { useRaisedResolution } from './step-camera';
import { SurroundingsClip } from './surroundings-clip';
import { useObjectUrl } from './use-object-url';
import { usePhotoPolling } from './use-photo-polling';

interface TakenPhoto {
  readonly id: string;
  readonly image: Blob;
}

interface DeskStepProps {
  readonly sessionId: string;
  /** 카메라를 다시 여는 동안에는 null이다. */
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly photos: ProctoringPhotos | null;
  readonly cameraControls: ReactNode;
  /** 마치지 않고 넘어갈 수 있을 때만 넣는다. */
  readonly leaveLabel: string | null;
  readonly onLeave: () => void;
  /** 서버에 있는 것이 바뀌었을 때 부른다. */
  readonly onChanged: () => Promise<void>;
}

/** 체크리스트, 주변 영상, 책상 사진을 차례로 한다. 새로고침하면 서버에 없는 것부터 이어서 한다. */
export function DeskStep({
  sessionId,
  stream,
  isCameraLive,
  photos,
  cameraControls,
  leaveLabel,
  onLeave,
  onChanged,
}: DeskStepProps) {
  // 이미 마친 책상을 다시 찍으러 왔으면 영상부터 다시 찍는다.
  const [isClipNeeded, setIsClipNeeded] = useState(
    () =>
      hasFinishedDesk(photos) ||
      findPhoto(photos, 'surroundings') === undefined,
  );
  const [taken, setTaken] = useState<TakenPhoto | null>(null);
  const takenUrl = useObjectUrl(taken?.image ?? null);
  const desk = findPhoto(photos, 'desk');
  const check = taken !== null && desk?.id === taken.id ? desk.check : null;
  useRaisedResolution(stream);
  usePhotoPolling(taken !== null && (!check || isChecking(check)), onChanged);

  const controls = (
    <>
      {cameraControls}
      {leaveLabel !== null && <Button onClick={onLeave}>{leaveLabel}</Button>}
    </>
  );
  if (!hasFinishedChecklist(photos)) {
    return (
      <>
        <DeskChecklist sessionId={sessionId} onSaved={onChanged} />
        {leaveLabel !== null && (
          <Button size="large" className="mt-2.5 w-full" onClick={onLeave}>
            {leaveLabel}
          </Button>
        )}
      </>
    );
  }
  if (isClipNeeded) {
    return (
      <SurroundingsClip
        sessionId={sessionId}
        stream={stream}
        isCameraLive={isCameraLive}
        controls={controls}
        onUploaded={async () => {
          await onChanged();
          setIsClipNeeded(false);
        }}
      />
    );
  }
  if (taken && takenUrl !== null) {
    return (
      <DeskResult
        key={taken.id}
        sessionId={sessionId}
        photoId={taken.id}
        photoUrl={takenUrl}
        // 올렸지만 아직 서버의 답을 받지 못했다.
        check={check ?? { status: 'waiting', aheadCount: 0, objects: [] }}
        onRetake={() => setTaken(null)}
        onAccepted={onChanged}
      />
    );
  }
  return (
    <DeskPhoto
      sessionId={sessionId}
      stream={stream}
      isCameraLive={isCameraLive}
      controls={controls}
      onUploaded={(id, image) => setTaken({ id, image })}
    />
  );
}
