'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { takeFacePhoto } from './face-frame';
import { createPhotoUrl, uploadPhoto } from './photo-api';

interface FacePhotoProps {
  readonly stream: MediaStream;
  /** 아직 감독을 만들고 있으면 undefined다. */
  readonly sessionId: string | undefined;
  /** 이미 올린 정면 사진. 없으면 undefined다. */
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

const SHOTS = [
  { kind: 'face', name: '정면 사진', button: '얼굴 사진 찍기' },
  {
    kind: 'face-turned',
    name: '고개를 돌린 사진',
    button: '고개를 돌리고 한 장 더 찍기',
  },
] as const;

/** 웹캠으로 정면과 고개를 조금 돌린 얼굴을 찍고, 확인한 사진만 올린다. 두 장이면 신분증과 더 정확하게 비교한다. */
export function FacePhoto({
  stream,
  sessionId,
  photoId,
  onUploaded,
  onSkip,
  hasPrepareFailed,
  onRetryPrepare,
}: FacePhotoProps) {
  /** 찍은 순서. SHOTS와 같다. */
  const [taken, setTaken] = useState<readonly TakenPhoto[]>([]);
  /** 화면에 보여 주는 사진의 주소. 버리거나 화면을 나갈 때 메모리를 돌려준다. */
  const urlsRef = useRef<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function releaseUrls(): void {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current = [];
  }

  useEffect(() => releaseUrls, []);

  function discard(): void {
    releaseUrls();
    setTaken([]);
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
      const url = URL.createObjectURL(image);
      urlsRef.current.push(url);
      setTaken((previous) => [...previous, { image, url }]);
    }, '사진을 찍지 못했습니다. 다시 눌러 주세요.');

  const upload = (id: string) =>
    run(async () => {
      // 휴대폰은 정면 사진이 있으면 다 찍은 것으로 보므로 정면을 마지막에 올린다.
      for (const [index, { image }] of [...taken.entries()].reverse()) {
        await uploadPhoto({
          device: 'computer',
          sessionId: id,
          kind: SHOTS[index].kind,
          image,
        });
      }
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
  const nextShot = SHOTS[taken.length];
  return (
    <div className="mt-5">
      {taken.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-3">
            {taken.map(({ url }, index) => (
              <Photo
                key={url}
                src={url}
                label={`방금 찍은 ${SHOTS[index].name}`}
              >
                {SHOTS[index].name}
              </Photo>
            ))}
          </div>
          <p role="status" className="text-chat mt-3">
            {nextShot
              ? '이제 고개를 왼쪽이나 오른쪽으로 조금만 돌리고 한 장 더 찍어 주세요. 두 눈이 모두 보여야 합니다.'
              : '두 장 모두 얼굴이 또렷하게 나왔나요? 신분증의 사진과 비교합니다.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Button
              variant="primary"
              disabled={isBusy || (!nextShot && sessionId === undefined)}
              onClick={() => {
                if (nextShot) {
                  take().catch(reportError);
                } else if (sessionId !== undefined) {
                  upload(sessionId).catch(reportError);
                }
              }}
            >
              {nextShot
                ? nextShot.button
                : isBusy
                  ? '올리는 중'
                  : '이 사진 쓰기'}
            </Button>
            <Button disabled={isBusy} onClick={discard}>
              처음부터 다시 찍기
            </Button>
          </div>
        </>
      ) : (
        <>
          {photoId !== undefined && sessionId !== undefined && (
            <Photo
              src={createPhotoUrl(sessionId, photoId)}
              label="올린 얼굴 사진"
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
              {photoId === undefined ? SHOTS[0].button : '얼굴 사진 다시 찍기'}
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
  readonly children: ReactNode;
}

function Photo({ src, label, children }: PhotoProps) {
  return (
    <figure className="m-0 max-w-[200px]">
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
