'use client';

import type { FoundObject, PhotoCheck } from '@project-c/contracts';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto, uploadPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { findObjects } from '../vision/phone-vision';
import { PlacementPhoto, PlacementSummary } from './placement-result';
import { REMOTE_SHOT_SECONDS } from './placement-shot';
import {
  hasFoundAllParts,
  shouldRetakePlacement,
} from './preparation-progress';
import { StepCamera, useRaisedResolution } from './step-camera';
import { takePhoto } from './take-photo';
import { useCountdown } from './use-countdown';
import { useObjectUrl } from './use-object-url';
import { usePhotoPolling } from './use-photo-polling';

/** 휴대폰을 세우고 자리에 앉을 시간 */
const TIMER_SECONDS = 10;

interface TakenPhoto {
  readonly id: string;
  readonly image: Blob;
  /** 이 휴대폰이 확인한 결과 */
  readonly check: PhotoCheck;
}

interface PlacementStepProps {
  readonly sessionId: string;
  /** 카메라를 다시 여는 동안에는 null이다. */
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  /** 컴퓨터에서 찍으라고 누른 요청. 없으면 null이다. */
  readonly shotId: string | null;
  /** 요청을 받아 찍기 시작할 때 부른다. */
  readonly onShotTaken: () => void;
  readonly cameraControls: ReactNode;
  readonly leaveLabel: string | null;
  readonly onLeave: () => void;
  readonly onChanged: () => Promise<void>;
}

/**
 * 휴대폰을 세우면 화면이 보이지 않으므로, 타이머나 컴퓨터의 버튼으로 찍고 바로 올린다. 모니터와 상반신을 모두
 * 찾으면 묻지 않고 넘어간다. 손은 자동으로 찾지 못하므로 이때는 확인하지 않는다.
 */
export function PlacementStep({
  sessionId,
  stream,
  isCameraLive,
  shotId,
  onShotTaken,
  cameraControls,
  leaveLabel,
  onLeave,
  onChanged,
}: PlacementStepProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [taken, setTaken] = useState<TakenPhoto | null>(null);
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
      const foundObjects = await findObjects('placement', image);
      const id = await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'placement',
        image,
        foundObjects,
      });
      const check = toCheck(foundObjects);
      if (hasFoundAllParts(check)) {
        try {
          await acceptPhoto('phone', sessionId, id);
          await onChanged();
          return;
        } catch (error) {
          // 넘어가지 못했으면 결과 화면에서 직접 누르게 한다.
          reportError(error);
        }
      }
      setTaken({ id, image, check });
    } catch (error) {
      reportError(error);
      setMessage(
        '사진을 올리지 못했습니다. 네트워크를 확인하고 다시 찍어 주세요.',
      );
    } finally {
      setIsBusy(false);
    }
  }, [sessionId, onChanged]);
  const { leftSeconds, start, cancel } = useCountdown(shoot);

  // 이 화면은 요청을 받고 열릴 수도 있으므로 처음 열 때의 요청도 찍는다.
  useEffect(() => {
    if (shotId !== null) {
      onShotTaken();
      setTaken(null);
      start(REMOTE_SHOT_SECONDS);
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

  if (taken && takenUrl !== null) {
    const { check } = taken;
    return (
      <CaptureLayout
        guide={
          <>
            <h1 className="title-page">세 가지가 모두 보이나요?</h1>
            <p className="mt-2 leading-[1.7]">
              휴대폰은 그대로 두고, 컴퓨터 화면에서 확인해도 됩니다.
            </p>
          </>
        }
        media={<PlacementPhoto photoUrl={takenUrl} check={check} />}
      >
        <PlacementSummary check={check} />
        <p role="alert" className="text-chat mt-3 text-red empty:hidden">
          {message}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button
            variant={shouldRetakePlacement(check) ? 'primary' : 'secondary'}
            size="large"
            disabled={isBusy}
            onClick={() => setTaken(null)}
          >
            다시 찍기
          </Button>
          <Button
            variant={shouldRetakePlacement(check) ? 'secondary' : 'primary'}
            size="large"
            disabled={isBusy}
            onClick={() => {
              accept(taken.id).catch(reportError);
            }}
          >
            모두 보입니다
          </Button>
        </div>
      </CaptureLayout>
    );
  }
  const isCounting = leftSeconds !== null;
  return (
    <CaptureLayout
      guide={
        <>
          <h1 className="title-page">휴대폰을 옆에 세워 주세요</h1>
          <p className="mt-2 leading-[1.7]">
            모니터, 상반신, 손이 함께 나오게 세우거나 눕히고 충전기를 연결해
            주세요. 컴퓨터 화면의 버튼으로도 찍을 수 있습니다.
          </p>
        </>
      }
      media={
        <StepCamera stream={stream} videoRef={videoRef}>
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
      }
    >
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
          ? '사진을 확인하고 올리는 중'
          : isCounting
            ? '그만 찍기'
            : `${TIMER_SECONDS}초 뒤에 찍기`}
      </Button>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {cameraControls}
        {leaveLabel !== null && <Button onClick={onLeave}>{leaveLabel}</Button>}
      </div>
    </CaptureLayout>
  );
}

function toCheck(foundObjects: readonly FoundObject[] | null): PhotoCheck {
  return foundObjects === null
    ? { status: 'unavailable', objects: [] }
    : {
        status: 'done',
        objects: foundObjects.map((found) => ({
          ...found,
          isDismissed: false,
        })),
      };
}
