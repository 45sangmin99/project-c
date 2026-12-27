'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/button';
import { CameraPreview } from '../camera-preview';
import { takeFacePhoto } from './face-frame';
import { createPhotoUrl, uploadPhoto } from './photo-api';

interface FacePhotoProps {
  readonly stream: MediaStream;
  /** 아직 감독을 만들고 있으면 undefined다. */
  readonly sessionId: string | undefined;
  /** 이미 올린 사진. 없으면 undefined다. */
  readonly photoId: string | undefined;
  readonly onUploaded: () => Promise<unknown>;
  /** 연습에서만 넣는다. 사진 없이 다음 단계로 넘어간다. */
  readonly onSkip?: () => void;
  readonly hasPrepareFailed: boolean;
  readonly onRetryPrepare: () => void;
}

interface TakenPhoto {
  readonly image: Blob;
  readonly url: string;
}

/** 웹캠으로 얼굴을 찍고, 확인한 사진만 올린다. */
export function FacePhoto({
  stream,
  sessionId,
  photoId,
  onUploaded,
  onSkip,
  hasPrepareFailed,
  onRetryPrepare,
}: FacePhotoProps) {
  const [taken, setTaken] = useState<TakenPhoto | null>(null);
  /** 화면에 보여 주는 사진의 주소. 버리거나 화면을 나갈 때 메모리를 돌려준다. */
  const urlRef = useRef<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function releaseUrl(): void {
    if (urlRef.current !== null) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }

  useEffect(() => releaseUrl, []);

  function discard(): void {
    releaseUrl();
    setTaken(null);
  }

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

  const take = () =>
    run(async () => {
      const image = await takeFacePhoto(stream);
      releaseUrl();
      const url = URL.createObjectURL(image);
      urlRef.current = url;
      setTaken({ image, url });
    }, '사진을 찍지 못했습니다. 다시 눌러 주세요.');

  const upload = (id: string, image: Blob) =>
    run(async () => {
      await uploadPhoto({
        device: 'computer',
        sessionId: id,
        kind: 'face',
        image,
      });
      await onUploaded();
      discard();
    }, '사진을 올리지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');

  if (hasPrepareFailed) {
    return (
      <div className="mt-5">
        <p role="alert" className="mb-3 leading-[1.7] text-red">
          감독을 준비하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.
        </p>
        <Button variant="primary" onClick={onRetryPrepare}>
          다시 준비하기
        </Button>
      </div>
    );
  }
  const alert = (
    <p role="alert" className="text-chat mt-3 text-red empty:hidden">
      {message}
    </p>
  );
  if (taken) {
    return (
      <>
        <p role="status" className="mt-2 leading-[1.7]">
          얼굴이 또렷하게 나왔으면 올려 주세요.
        </p>
        <div className="mt-5 max-w-[640px]">
          <Photo src={taken.url} label="방금 찍은 얼굴 사진" />
        </div>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button
            variant="primary"
            size="large"
            disabled={isBusy || sessionId === undefined}
            onClick={() => {
              if (sessionId !== undefined) {
                upload(sessionId, taken.image).catch(reportError);
              }
            }}
          >
            {isBusy ? '올리는 중' : '이 사진 쓰기'}
          </Button>
          <Button size="large" disabled={isBusy} onClick={discard}>
            다시 찍기
          </Button>
        </div>
        {alert}
      </>
    );
  }
  const hasUploaded = photoId !== undefined && sessionId !== undefined;
  return (
    <>
      <p role="status" className="mt-2 leading-[1.7]">
        {hasUploaded
          ? '왼쪽은 지금 모습, 오른쪽은 올린 사진입니다.'
          : '정면을 보고 찍어 주세요. 말할 때 마이크 막대가 움직이는지도 봐 주세요.'}
      </p>
      {hasUploaded ? (
        <div className="grid max-w-[640px] grid-cols-2 items-start gap-3">
          <CameraPreview stream={stream} />
          <div className="mt-5">
            <Photo
              src={createPhotoUrl(sessionId, photoId)}
              label="올린 얼굴 사진"
            />
          </div>
        </div>
      ) : (
        <CameraPreview stream={stream} />
      )}
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Button
          variant={hasUploaded ? 'secondary' : 'primary'}
          size="large"
          disabled={isBusy}
          onClick={() => {
            take().catch(reportError);
          }}
        >
          {hasUploaded ? '얼굴 사진 다시 찍기' : '얼굴 사진 찍기'}
        </Button>
        {!hasUploaded && onSkip && (
          <Button size="large" disabled={isBusy} onClick={onSkip}>
            얼굴 사진 없이 연습하기
          </Button>
        )}
      </div>
      {alert}
    </>
  );
}

interface PhotoProps {
  readonly src: string;
  readonly label: string;
}

function Photo({ src, label }: PhotoProps) {
  return (
    <img
      src={src}
      alt={label}
      className="aspect-video w-full rounded-control bg-ink object-cover"
    />
  );
}
