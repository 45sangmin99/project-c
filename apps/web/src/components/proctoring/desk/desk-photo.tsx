'use client';

import type { FoundObject } from '@project-c/contracts';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto, uploadPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { findObjects } from '../vision/phone-vision';
import { StepCamera } from './step-camera';
import { takePhoto } from './take-photo';
import { useObjectUrl } from './use-object-url';

/** 올린 사진과, 이 휴대폰이 찾은 물건. 확인하지 못했으면 null이다. */
export interface UploadedDesk {
  readonly id: string;
  readonly image: Blob;
  readonly foundObjects: readonly FoundObject[] | null;
}

interface DeskPhotoProps {
  readonly sessionId: string;
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly controls: ReactNode;
  /** 찾은 물건이 있거나 확인하지 못했을 때 부른다. 응시자가 결과를 보고 답한다. */
  readonly onUploaded: (desk: UploadedDesk) => void;
  /** 치울 물건을 찾지 못해 그대로 넘어갔을 때 부른다. */
  readonly onAccepted: () => Promise<void>;
}

/** 책상 전체를 한 장 찍고, 응시자가 확인한 사진에서 물건을 찾아 함께 올린다. */
export function DeskPhoto({
  sessionId,
  stream,
  isCameraLive,
  controls,
  onUploaded,
  onAccepted,
}: DeskPhotoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [image, setImage] = useState<Blob | null>(null);
  const [progress, setProgress] = useState<'checking' | 'uploading' | null>(
    null,
  );
  const [message, setMessage] = useState<string | null>(null);
  const url = useObjectUrl(image);

  async function shoot(video: HTMLVideoElement): Promise<void> {
    setMessage(null);
    try {
      setImage(await takePhoto(video));
    } catch (error) {
      reportError(error);
      setMessage('사진을 찍지 못했습니다. 다시 눌러 주세요.');
    }
  }

  async function upload(photo: Blob): Promise<void> {
    setProgress('checking');
    setMessage(null);
    const foundObjects = await findObjects('desk', photo);
    setProgress('uploading');
    let id: string;
    try {
      id = await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'desk',
        image: photo,
        foundObjects,
      });
    } catch (error) {
      reportError(error);
      setProgress(null);
      setMessage(
        '사진을 올리지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
      );
      return;
    }
    if (foundObjects?.length === 0) {
      try {
        await acceptPhoto('phone', sessionId, id);
        await onAccepted();
        return;
      } catch (error) {
        // 넘어가지 못했으면 결과 화면에서 직접 누르게 한다.
        reportError(error);
      }
    }
    onUploaded({ id, image: photo, foundObjects });
  }

  if (image && url !== null) {
    return (
      <CaptureLayout
        guide={
          <>
            <h1 className="title-page">이 사진을 올릴까요?</h1>
            <p className="mt-2 leading-[1.7]">
              책상 전체가 또렷하고, 신분증 같은 개인정보가 없으면 올려 주세요.
              치울 물건은 휴대폰이 찾고, 사진은 담당자도 봅니다.
            </p>
          </>
        }
        media={
          <img
            src={url}
            alt="방금 찍은 책상"
            className="max-h-[52dvh] w-full rounded-control bg-ink object-contain landscape-phone:max-h-[calc(100dvh-24px)]"
          />
        }
      >
        <p role="alert" className="text-chat mt-3 text-red empty:hidden">
          {message}
        </p>
        <p role="status" className="text-chat mt-3 empty:hidden">
          {progress === 'checking' &&
            '보통 몇 초 걸립니다. 처음에는 확인에 쓸 파일을 받느라 더 걸릴 수 있고, 길어도 30초 안에 넘어갑니다.'}
        </p>
        <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2.5">
          <Button
            size="large"
            disabled={progress !== null}
            onClick={() => {
              setImage(null);
              setMessage(null);
            }}
          >
            다시 찍기
          </Button>
          <Button
            variant="primary"
            size="large"
            disabled={progress !== null}
            onClick={() => {
              upload(image).catch(reportError);
            }}
          >
            {progress === 'checking'
              ? '물건을 찾는 중'
              : progress === 'uploading'
                ? '올리는 중'
                : '이 사진 올리기'}
          </Button>
        </div>
      </CaptureLayout>
    );
  }
  return (
    <CaptureLayout
      guide={
        <>
          <h1 className="title-page">책상 사진을 찍어 주세요</h1>
          <p className="mt-2 leading-[1.7]">
            조금 물러나 책상 전체가 한 장에 나오게 찍어 주세요. 신분증은 보이지
            않는 곳에 두세요.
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
        disabled={!stream || !isCameraLive}
        onClick={() => {
          if (videoRef.current) {
            shoot(videoRef.current).catch(reportError);
          }
        }}
      >
        책상 찍기
      </Button>
      <div className="mt-3 flex flex-wrap items-center gap-3">{controls}</div>
    </CaptureLayout>
  );
}
