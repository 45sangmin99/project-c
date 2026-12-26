'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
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
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (taken) {
        URL.revokeObjectURL(taken.url);
      }
    },
    [taken],
  );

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
      setTaken({ image, url: URL.createObjectURL(image) });
    }, '사진을 찍지 못했습니다. 다시 눌러 주세요.');

  const upload = (photo: TakenPhoto, id: string) =>
    run(async () => {
      await uploadPhoto({
        device: 'computer',
        sessionId: id,
        kind: 'face',
        image: photo.image,
      });
      await onUploaded();
      setTaken(null);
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
  return (
    <div className="mt-5">
      {taken ? (
        <>
          <Photo src={taken.url} label="방금 찍은 얼굴 사진">
            얼굴 전체가 또렷하게 나왔나요? 담당자가 신분증의 사진과 비교합니다.
          </Photo>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Button
              variant="primary"
              disabled={isBusy || sessionId === undefined}
              onClick={() => {
                if (sessionId !== undefined) {
                  upload(taken, sessionId).catch(reportError);
                }
              }}
            >
              {isBusy ? '올리는 중' : '이 사진 쓰기'}
            </Button>
            <Button disabled={isBusy} onClick={() => setTaken(null)}>
              다시 찍기
            </Button>
          </div>
        </>
      ) : (
        <>
          {photoId !== undefined && sessionId !== undefined && (
            <Photo
              src={createPhotoUrl(sessionId, photoId)}
              label="올린 얼굴 사진"
              isSmall
            >
              얼굴 사진을 올렸어요.
            </Photo>
          )}
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Button
              variant={photoId === undefined ? 'primary' : 'secondary'}
              disabled={isBusy}
              onClick={() => {
                take().catch(reportError);
              }}
            >
              {photoId === undefined ? '얼굴 사진 찍기' : '얼굴 사진 다시 찍기'}
            </Button>
            {photoId === undefined && onSkip && (
              <Button disabled={isBusy} onClick={onSkip}>
                얼굴 사진 없이 연습하기
              </Button>
            )}
          </div>
        </>
      )}
      <p role="alert" className="text-chat mt-2.5 text-red empty:hidden">
        {message}
      </p>
    </div>
  );
}

interface PhotoProps {
  readonly src: string;
  readonly label: string;
  /** 이미 확인한 사진은 작게 보여 준다. */
  readonly isSmall?: boolean;
  readonly children: ReactNode;
}

function Photo({ src, label, isSmall = false, children }: PhotoProps) {
  return (
    <figure className={isSmall ? 'm-0 max-w-[160px]' : 'm-0 max-w-[320px]'}>
      <img
        src={src}
        alt={label}
        className="aspect-video w-full rounded-control bg-ink object-contain"
      />
      <figcaption role="status" className="text-chat mt-2">
        {children}
      </figcaption>
    </figure>
  );
}
