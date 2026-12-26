'use client';

import type { FaceMatch } from '@project-c/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { compareWithFacePhoto } from '../vision/phone-vision';
import {
  describeMatchToApplicant,
  type FaceMatchState,
} from './face-match-text';
import { IdCardCamera } from './id-card-camera';
import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
  ID_CARD_LAYOUTS,
  type IdCardKind,
} from './id-card-layout';
import { takeMaskedPhoto } from './id-card-photo';
import { IdCardReview } from './id-card-review';
import { uploadPhoto } from './photo-api';
import { discardCanvas, encodeJpeg } from './photo-canvas';

const KINDS: readonly IdCardKind[] = ['resident', 'driver'];

interface IdCardStepProps {
  readonly sessionId: string;
  /** 카메라를 다시 여는 동안에는 null이다. */
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  /** 카메라를 바꾸거나 다시 켜는 버튼 */
  readonly cameraControls: ReactNode;
  /** 찍지 않고 넘어갈 수 있을 때만 넣는다. */
  readonly leaveLabel: string | null;
  /** 카메라 앞에 신분증을 꺼내기 시작할 때 부른다. */
  readonly onTakeOut: () => void;
  readonly onLeave: () => void;
  readonly onUploaded: () => void;
}

/**
 * 신분증을 찍고, 가려진 결과를 응시자가 확인하면 올린다. 확인하는 동안 가린 사진의 얼굴을 시작 전 얼굴 사진과 비교한다.
 * 찍은 사진은 이 화면의 메모리에만 있다. 올리거나 화면을 벗어나면 바로 버린다.
 */
export function IdCardStep({
  sessionId,
  stream,
  isCameraLive,
  cameraControls,
  leaveLabel,
  onTakeOut,
  onLeave,
  onUploaded,
}: IdCardStepProps) {
  const [kind, setKind] = useState<IdCardKind | null>(null);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [match, setMatch] = useState<FaceMatchState>();
  /** 마지막으로 찍은 신분증을 비교하는 일 */
  const comparingRef = useRef<Promise<FaceMatch | null>>(Promise.resolve(null));

  useEffect(
    () => () => {
      if (photo) {
        discardCanvas(photo);
      }
    },
    [photo],
  );

  useEffect(() => {
    // 확인을 마치고 올리는 중이면 끝까지 올린다. 다 올리면 버린다.
    if (!photo || isUploading) {
      return;
    }
    function discardWhenHidden(): void {
      if (document.visibilityState === 'hidden') {
        setPhoto(null);
        setMessage('화면을 벗어나 찍은 사진을 지웠습니다. 다시 찍어 주세요.');
      }
    }
    // 다른 앱에 가 있는 동안 올리지 못했으면 여기에서 버린다.
    discardWhenHidden();
    document.addEventListener('visibilitychange', discardWhenHidden);
    return () =>
      document.removeEventListener('visibilitychange', discardWhenHidden);
  }, [photo, isUploading]);

  function shoot(video: HTMLVideoElement, chosen: IdCardKind): void {
    const masked = takeMaskedPhoto(video, chosen);
    const comparing = compareWithFacePhoto(sessionId, masked);
    comparingRef.current = comparing;
    setMessage(null);
    setMatch(undefined);
    setPhoto(masked);
    comparing
      .then((result) => {
        // 그사이에 다시 찍었으면 앞의 결과를 보여 주지 않는다.
        if (comparingRef.current === comparing) {
          setMatch(result);
        }
      })
      .catch(reportError);
  }

  async function upload(masked: HTMLCanvasElement): Promise<void> {
    setIsUploading(true);
    setMessage(null);
    try {
      // 다른 앱으로 넘어가면 사진을 버리므로, 비교를 기다리기 전에 파일을 만든다.
      const image = await encodeJpeg(masked);
      await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'id-card',
        image,
        faceMatch: await comparingRef.current,
      });
    } catch (error) {
      reportError(error);
      setIsUploading(false);
      setMessage(
        '신분증을 올리지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
      );
      return;
    }
    // 그사이에 이 화면을 벗어났으면 사진은 이미 버렸다.
    if (masked.width > 0) {
      onUploaded();
    }
  }

  // 신분증을 꺼낸 다음에도 그만둘 수 있게 한다.
  const leaveButton = leaveLabel !== null && (
    <Button disabled={isUploading} onClick={onLeave}>
      {leaveLabel}
    </Button>
  );
  if (kind !== null && photo) {
    return (
      <IdCardReview
        photo={photo}
        kind={kind}
        isUploading={isUploading}
        matchMessage={describeMatchToApplicant(match)}
        errorMessage={message}
        leaveButton={leaveButton}
        onRetake={() => {
          setPhoto(null);
          setMessage(null);
        }}
        onConfirm={() => {
          upload(photo).catch(reportError);
        }}
      />
    );
  }
  if (kind !== null) {
    return (
      <IdCardCamera
        stream={stream}
        layout={ID_CARD_LAYOUTS[kind]}
        isReady={isCameraLive}
        guide={
          <>
            <h1 className="title-page">틀에 맞춰 찍어 주세요</h1>
            <p className="mt-2 leading-[1.7]">
              {ID_CARD_LAYOUTS[kind].name}의 앞면을 밝은 곳에 놓고 네 모서리를
              틀에 맞춰 주세요. 어두운 자리는 찍는 순간 검게 칠합니다.
            </p>
            <p role="alert" className="text-chat mt-2 text-red empty:hidden">
              {message ??
                (stream && !isCameraLive
                  ? '카메라가 멈췄습니다. 돌아오지 않으면 카메라를 다시 켜 주세요.'
                  : null)}
            </p>
          </>
        }
        controls={
          <>
            {cameraControls}
            <Button
              onClick={() => {
                setKind(null);
                setMessage(null);
              }}
            >
              신분증 다시 고르기
            </Button>
            {leaveButton}
          </>
        }
        onShoot={(video) => shoot(video, kind)}
      />
    );
  }
  return (
    <>
      <h1 className="title-page">신분증을 찍어 주세요</h1>
      <p className="mt-2 leading-[1.7]">
        이 휴대폰이 신분증의 사진과 시작 전 얼굴 사진을 비교하고, 같은
        사람인지는 담당자가 직접 보고 판단합니다. 가리기 전의 사진은 이 휴대폰에
        저장하지 않고, 어디로도 보내지 않습니다.
      </p>
      <dl className="mt-5 divide-y divide-line-row border-y border-line leading-[1.7]">
        <HiddenItems name="모두 가리는 것" items={HIDDEN_ON_ALL} />
        <HiddenItems
          name="운전면허증에서 더 가리는 것"
          items={HIDDEN_ON_DRIVER}
        />
      </dl>
      <div className="mt-6 grid gap-2.5">
        {KINDS.map((option) => (
          <Button
            key={option}
            variant="primary"
            size="large"
            onClick={() => {
              setKind(option);
              onTakeOut();
            }}
          >
            {ID_CARD_LAYOUTS[option].name} 찍기
          </Button>
        ))}
        {leaveLabel !== null && (
          <Button size="large" onClick={onLeave}>
            {leaveLabel}
          </Button>
        )}
      </div>
    </>
  );
}

interface HiddenItemsProps {
  readonly name: string;
  readonly items: readonly string[];
}

function HiddenItems({ name, items }: HiddenItemsProps) {
  return (
    <div className="py-3">
      <dt className="font-semibold text-ink">{name}</dt>
      <dd>{items.join(', ')}</dd>
    </div>
  );
}
