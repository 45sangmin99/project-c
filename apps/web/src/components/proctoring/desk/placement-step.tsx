'use client';

import type { ProctoringPhotos } from '@project-c/contracts';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto, uploadPhoto } from '../identity/photo-api';
import { PlacementOutline } from './placement-outline';
import { PlacementResult } from './placement-result';
import { findPhoto, isChecking } from './preparation-progress';
import { StepCamera, useRaisedResolution } from './step-camera';
import { takePhoto } from './take-photo';
import { useCountdown } from './use-countdown';
import { useObjectUrl } from './use-object-url';
import { usePhotoPolling } from './use-photo-polling';

/** 휴대폰을 세우고 자리에 앉을 시간 */
const TIMER_SECONDS = 10;
/** 컴퓨터에서 누른 다음 손을 키보드로 옮길 시간 */
export const REMOTE_SECONDS = 3;

interface TakenPhoto {
  readonly id: string;
  readonly image: Blob;
}

interface PlacementStepProps {
  readonly sessionId: string;
  /** 카메라를 다시 여는 동안에는 null이다. */
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly photos: ProctoringPhotos | null;
  /** 컴퓨터에서 찍으라고 누른 요청. 없으면 null이다. */
  readonly shotId: string | null;
  /** 요청을 받아 찍기 시작할 때 부른다. */
  readonly onShotTaken: () => void;
  readonly cameraControls: ReactNode;
  readonly leaveLabel: string | null;
  readonly onLeave: () => void;
  readonly onChanged: () => Promise<void>;
}

/** 휴대폰을 세우면 화면이 보이지 않으므로, 타이머나 컴퓨터의 버튼으로 찍고 바로 올린다. */
export function PlacementStep({
  sessionId,
  stream,
  isCameraLive,
  photos,
  shotId,
  onShotTaken,
  cameraControls,
  leaveLabel,
  onLeave,
  onChanged,
}: PlacementStepProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [taken, setTaken] = useState<TakenPhoto | null>(null);
  const [isMirrored, setIsMirrored] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const takenUrl = useObjectUrl(taken?.image ?? null);
  useRaisedResolution(stream);
  // 컴퓨터에서 확인하면 이 화면도 넘어간다.
  usePhotoPolling(true, onChanged);

  const shoot = useCallback(async () => {
    setIsBusy(true);
    setMessage(null);
    try {
      if (!videoRef.current) {
        throw new Error('카메라 화면이 없습니다.');
      }
      const image = await takePhoto(videoRef.current);
      const id = await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'placement',
        image,
      });
      setTaken({ id, image });
    } catch (error) {
      reportError(error);
      setMessage(
        '사진을 올리지 못했습니다. 네트워크를 확인하고 다시 찍어 주세요.',
      );
    }
    setIsBusy(false);
  }, [sessionId]);
  const { leftSeconds, start, cancel } = useCountdown(shoot);

  // 이 화면은 요청을 받고 열릴 수도 있으므로 처음 열 때의 요청도 찍는다.
  useEffect(() => {
    if (shotId !== null) {
      onShotTaken();
      setTaken(null);
      start(REMOTE_SECONDS);
    }
  }, [shotId, onShotTaken, start]);

  // 검은 화면이 찍히지 않게 한다.
  useEffect(() => {
    if (!isCameraLive) {
      cancel();
    }
  }, [isCameraLive, cancel]);

  async function accept(photoId: string): Promise<void> {
    setIsBusy(true);
    setMessage(null);
    try {
      await acceptPhoto('phone', sessionId, photoId);
      await onChanged();
    } catch (error) {
      reportError(error);
      setMessage('넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');
    }
    setIsBusy(false);
  }

  const placement = findPhoto(photos, 'placement');
  if (taken && takenUrl !== null) {
    const check = (placement?.id === taken.id ? placement.check : null) ?? {
      status: 'waiting',
      aheadCount: 0,
      objects: [],
    };
    return (
      <>
        <h1 className="title-page">세 가지가 모두 보이나요?</h1>
        <p className="mt-2 mb-4 leading-[1.7]">
          휴대폰은 그대로 두고, 컴퓨터 화면에서 확인해도 됩니다.
        </p>
        <PlacementResult photoUrl={takenUrl} check={check} />
        <p role="alert" className="text-chat mt-3 text-red empty:hidden">
          {message}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button size="large" disabled={isBusy} onClick={() => setTaken(null)}>
            다시 찍기
          </Button>
          <Button
            variant="primary"
            size="large"
            disabled={isBusy || isChecking(check)}
            onClick={() => {
              accept(taken.id).catch(reportError);
            }}
          >
            모두 보입니다
          </Button>
        </div>
      </>
    );
  }
  const isCounting = leftSeconds !== null;
  return (
    <>
      <h1 className="title-page">휴대폰을 옆에 세워 주세요</h1>
      <p className="mt-2 leading-[1.7]">
        모니터, 상반신, 손이 함께 나오게 옆에 세우고 충전기를 연결해 주세요.
        휴대폰을 가로로 눕히면 맞추기 쉽습니다. 세운 다음에는 컴퓨터 화면의
        버튼으로도 찍을 수 있습니다.
      </p>
      <StepCamera stream={stream} videoRef={videoRef}>
        <PlacementOutline isMirrored={isMirrored} />
        {isCounting && (
          <p
            role="timer"
            className="absolute inset-0 grid place-items-center text-[6rem] leading-none font-bold text-on-fill tabular-nums"
          >
            <span className="rounded-panel bg-ink/65 px-8 py-4">
              {leftSeconds}
            </span>
          </p>
        )}
      </StepCamera>
      <p role="alert" className="text-chat mt-3 text-red empty:hidden">
        {message}
      </p>
      <Button
        variant="primary"
        size="large"
        className="mt-4 w-full"
        disabled={!stream || !isCameraLive || isBusy}
        onClick={() => (isCounting ? cancel() : start(TIMER_SECONDS))}
      >
        {isBusy
          ? '올리는 중'
          : isCounting
            ? '그만 찍기'
            : `${TIMER_SECONDS}초 뒤에 찍기`}
      </Button>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={() => setIsMirrored((previous) => !previous)}>
          윤곽선 좌우 바꾸기
        </Button>
        {cameraControls}
        {leaveLabel !== null && <Button onClick={onLeave}>{leaveLabel}</Button>}
      </div>
    </>
  );
}
