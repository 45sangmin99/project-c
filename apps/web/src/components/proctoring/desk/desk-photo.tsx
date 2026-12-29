'use client';

import type { FoundObject } from '@project-c/contracts';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto, uploadPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { CHECKING_NOTE, UPLOAD_NOTE } from '../phone/phone-labels';
import { StepHeading } from '../phone/step-heading';
import { SwitchCameraButton } from '../phone/switch-camera-button';
import { findObjects } from '../vision/phone-vision';
import { ClearAgain } from './clear-again';
import { StepCamera } from './step-camera';
import { takePhoto } from './take-photo';

interface CheckedPhoto {
  readonly photo: Blob;
  /** 확인하지 못했으면 null이다. */
  readonly foundObjects: readonly FoundObject[] | null;
}

interface DeskPhotoProps {
  readonly sessionId: string;
  /** 연습이면 찍은 것이 이 휴대폰을 떠나지 않는다. */
  readonly isPractice: boolean;
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly controls: ReactNode;
  readonly onAccepted: () => Promise<void>;
}

/** 책상 전체를 한 장 찍는다. 치울 물건이 있으면 자리를 보여 주고 다시 찍을지 고르게 하고, 없으면 저절로 올리고 넘어간다. */
export function DeskPhoto({
  sessionId,
  isPractice,
  stream,
  isCameraLive,
  controls,
  onAccepted,
}: DeskPhotoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [cluttered, setCluttered] = useState<CheckedPhoto | null>(null);
  /** 확인했지만 올리지 못한 사진 */
  const [unsent, setUnsent] = useState<CheckedPhoto | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run(
    task: () => Promise<void>,
    failureMessage: string,
  ): Promise<void> {
    setIsBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      reportError(error);
      setMessage(failureMessage);
    }
    setIsBusy(false);
  }

  const shoot = (video: HTMLVideoElement) =>
    run(async () => {
      const photo = await takePhoto(video);
      const checked = { photo, foundObjects: await findObjects('desk', photo) };
      if (checked.foundObjects?.length) {
        setCluttered(checked);
      } else {
        await send(checked);
      }
    }, '사진을 찍지 못했습니다. 다시 눌러 주세요.');

  const send = (checked: CheckedPhoto) =>
    run(async () => {
      setUnsent(checked);
      const id = await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'desk',
        image: checked.photo,
        foundObjects: checked.foundObjects,
      });
      await acceptPhoto('phone', sessionId, id);
      await onAccepted();
      setUnsent(null);
    }, '다음으로 넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');

  if (cluttered) {
    return (
      <ClearAgain
        photos={[
          { photo: cluttered.photo, objects: cluttered.foundObjects ?? [] },
        ]}
        step="desk"
        isPractice={isPractice}
        buttonLabel="치우고 다시 찍기"
        onRetake={() => setCluttered(null)}
        onSubmit={() => {
          setCluttered(null);
          send(cluttered).catch(reportError);
        }}
      />
    );
  }
  return (
    <CaptureLayout
      guide={
        <>
          <StepHeading step="desk">책상 전체를 찍어 주세요</StepHeading>
          {!isPractice && <p className="mt-1 leading-[1.7]">{UPLOAD_NOTE}</p>}
        </>
      }
      media={
        <StepCamera videoRef={videoRef}>
          {!isBusy && <SwitchCameraButton />}
        </StepCamera>
      }
      action={
        <>
          <Button
            variant="primary"
            size="large"
            className="w-full"
            disabled={isBusy || (!unsent && (!stream || !isCameraLive))}
            onClick={() => {
              if (unsent) {
                send(unsent).catch(reportError);
              } else if (videoRef.current) {
                shoot(videoRef.current).catch(reportError);
              }
            }}
          >
            {isBusy
              ? '사진을 확인하는 중'
              : unsent
                ? '다시 시도하기'
                : '책상 찍기'}
          </Button>
          <div className="mt-2.5 grid gap-2.5 empty:hidden">{controls}</div>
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
