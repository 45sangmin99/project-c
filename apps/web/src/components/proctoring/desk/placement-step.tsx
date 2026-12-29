'use client';

import type { FoundObject } from '@project-c/contracts';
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
import { CHECKING_NOTE } from '../phone/phone-labels';
import { StepHeading } from '../phone/step-heading';
import { SwitchCameraButton } from '../phone/switch-camera-button';
import { findObjects } from '../vision/phone-vision';
import { ClearAgain } from './clear-again';
import { REMOTE_SHOT_SECONDS } from './placement-shot';
import {
  isPlacementReady,
  listClutter,
  listMissingParts,
  toCheck,
} from './preparation-progress';
import { StepCamera, useRaisedResolution } from './step-camera';
import { takePhoto } from './take-photo';
import { useCountdown } from './use-countdown';

/** 휴대폰을 세우고 자리에 앉을 시간 */
const TIMER_SECONDS = 10;
/** 컴퓨터에서 그대로 제출했는지 묻는 간격 */
const CHECK_MS = 2000;

interface TakenPhoto {
  /** 서버에 올린 사진의 ID */
  readonly id: string;
  readonly image: Blob;
  /** 이 휴대폰이 확인한 결과. 확인하지 못했으면 null이다. */
  readonly foundObjects: readonly FoundObject[] | null;
}

interface PlacementStepProps {
  readonly sessionId: string;
  /** 연습이면 찍은 것이 이 휴대폰을 떠나지 않는다. */
  readonly isPractice: boolean;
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
 * 세워 둔 휴대폰은 손이 닿지 않으므로, 타이머나 컴퓨터의 버튼으로 찍고 바로 올린다. 모니터와 상반신이 나오고
 * 치울 것이 없으면 저절로 넘어간다. 아니면 이 화면과 컴퓨터에 모두 보여 주고, 어느 쪽에서든 다시 찍거나 그대로 제출할 수 있다. 손은
 * 자동으로 찾지 못한다.
 */
export function PlacementStep({
  sessionId,
  isPractice,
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
  useRaisedResolution(stream);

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
      if (isPlacementReady(toCheck(foundObjects))) {
        await acceptPhoto('phone', sessionId, id);
        await onChanged();
      } else {
        setTaken({ id, image, foundObjects });
      }
    } catch (error) {
      reportError(error);
      setMessage(
        '다음으로 넘어가지 못했습니다. 네트워크를 확인하고 다시 찍어 주세요.',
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

  // 컴퓨터에서 그대로 제출하면 이 화면도 넘어간다.
  const isAsking = taken !== null;
  useEffect(() => {
    if (!isAsking) {
      return;
    }
    const timer = setInterval(() => {
      // 네트워크가 끊겼으면 다음에 다시 묻는다.
      onChanged().catch(() => undefined);
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [isAsking, onChanged]);

  async function submit(photoId: string): Promise<void> {
    setIsBusy(true);
    setMessage(null);
    try {
      await acceptPhoto('phone', sessionId, photoId);
      await onChanged();
    } catch (error) {
      reportError(error);
      setMessage(
        '다음으로 넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
      );
    }
    setIsBusy(false);
  }

  if (taken) {
    const check = toCheck(taken.foundObjects);
    return (
      <ClearAgain
        photos={[{ photo: taken.image, objects: listClutter(check) }]}
        step="placement"
        missingParts={listMissingParts(check)}
        isPractice={isPractice}
        buttonLabel={`${TIMER_SECONDS}초 뒤에 다시 찍기`}
        isBusy={isBusy}
        message={message}
        onRetake={() => {
          setTaken(null);
          start(TIMER_SECONDS);
        }}
        onSubmit={() => {
          submit(taken.id).catch(reportError);
        }}
      />
    );
  }
  const isCounting = leftSeconds !== null;
  return (
    <CaptureLayout
      guide={
        <>
          <StepHeading step="placement">
            옆모습이 나오게 세워 주세요
          </StepHeading>
          <p className="mt-1 leading-[1.7]">
            모니터와 손도 함께 보여야 합니다. 충전기를 연결해 주세요.
            {!isPractice && ' 찍으면 바로 올라갑니다.'}
          </p>
        </>
      }
      media={
        <StepCamera videoRef={videoRef}>
          {!isCounting && !isBusy && <SwitchCameraButton />}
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
      action={
        <>
          <Button
            variant="primary"
            size="large"
            className="w-full"
            disabled={!stream || !isCameraLive || isBusy}
            onClick={() => (isCounting ? cancel() : start(TIMER_SECONDS))}
          >
            {isBusy
              ? '사진을 확인하는 중'
              : isCounting
                ? '그만 찍기'
                : `${TIMER_SECONDS}초 뒤에 찍기`}
          </Button>
          <div className="mt-2.5 grid gap-2.5 empty:hidden">
            {cameraControls}
            {leaveLabel !== null && (
              <Button size="large" onClick={onLeave}>
                {leaveLabel}
              </Button>
            )}
          </div>
        </>
      }
    >
      <p role="alert" className="text-chat mt-3 text-red-ink empty:hidden">
        {message}
      </p>
      <p role="status" className="text-chat mt-3 empty:hidden">
        {isBusy && CHECKING_NOTE}
      </p>
    </CaptureLayout>
  );
}
