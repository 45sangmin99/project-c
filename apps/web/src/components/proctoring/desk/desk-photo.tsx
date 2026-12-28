'use client';

import type { FoundObject } from '@project-c/contracts';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto, uploadPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { findObjects } from '../vision/phone-vision';
import { ClearAgain } from './clear-again';
import { StepCamera } from './step-camera';
import { takePhoto } from './take-photo';

/** 치울 것이 있어도 이만큼 찍으면 넘어간다. 치울 수 없는 것을 잘못 볼 수 있다. */
const MAX_TAKES = 3;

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

/** 책상 전체를 한 장 찍는다. 치울 물건이 있으면 자리를 보여 주고 다시 찍게 하고, 없으면 저절로 올리고 넘어간다. */
export function DeskPhoto({
  sessionId,
  isPractice,
  stream,
  isCameraLive,
  controls,
  onAccepted,
}: DeskPhotoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const takeCountRef = useRef(0);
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
      takeCountRef.current++;
      if (checked.foundObjects?.length && takeCountRef.current < MAX_TAKES) {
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
      await acceptPhoto(sessionId, id);
      await onAccepted();
      setUnsent(null);
    }, '다음으로 넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');

  if (cluttered) {
    return (
      <ClearAgain
        photos={[
          { photo: cluttered.photo, objects: cluttered.foundObjects ?? [] },
        ]}
        buttonLabel="다시 찍기"
        onRetake={() => setCluttered(null)}
      />
    );
  }
  return (
    <CaptureLayout
      guide={
        <>
          <h1 className="title-page">책상 사진을 찍어 주세요</h1>
          <p className="mt-2 leading-[1.7]">
            조금 물러나 책상 전체가 한 장에 나오게 찍어 주세요.{' '}
            {!isPractice && (
              <strong className="font-semibold text-ink">
                찍으면 바로 올라가니 신분증 같은 개인정보는 보이지 않는 곳에
                두세요.
              </strong>
            )}
          </p>
        </>
      }
      media={<StepCamera stream={stream} videoRef={videoRef} />}
    >
      <p role="alert" className="text-chat mt-3 text-red empty:hidden">
        {message}
      </p>
      <Button
        variant="primary"
        size="large"
        className="mt-4 w-full"
        disabled={isBusy || (!unsent && (!stream || !isCameraLive))}
        onClick={() => {
          if (unsent) {
            send(unsent).catch(reportError);
          } else if (videoRef.current) {
            shoot(videoRef.current).catch(reportError);
          }
        }}
      >
        {isBusy ? '사진을 확인하는 중' : unsent ? '다시 시도하기' : '책상 찍기'}
      </Button>
      <p role="status" className="text-chat mt-3 empty:hidden">
        {isBusy &&
          '보통 몇 초 걸립니다. 처음에는 확인에 쓸 파일을 받느라 30초까지 걸릴 수 있습니다.'}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">{controls}</div>
    </CaptureLayout>
  );
}
