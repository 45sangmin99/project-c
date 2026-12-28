'use client';

import type { FaceMatch } from '@project-c/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { MoreDetails } from '../../ui/more-details';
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
import { IdCardReader } from './id-card-reader';
import { IdCardReview } from './id-card-review';
import { uploadPhoto } from './photo-api';
import { discardCanvas, encodeJpeg } from './photo-canvas';

/** 많이 쓰는 주민등록증을 앞에 두고 기본 버튼으로 보여 준다. */
const KINDS: readonly IdCardKind[] = ['resident', 'driver'];

/**
 * - intro: 가리는 정보를 알리고 신분증을 꺼내게 한다
 * - auto: 비추면 저절로 찍는다
 * - manual: 자동으로 찍지 못할 때, 종류를 고르고 틀에 맞춰 직접 찍는다
 */
type Mode = 'intro' | 'auto' | 'manual';

interface TakenCard {
  /** 가린 사진 */
  readonly photo: HTMLCanvasElement;
  readonly kind: IdCardKind;
}

interface IdCardStepProps {
  readonly sessionId: string;
  /** 연습이면 찍은 것이 이 휴대폰을 떠나지 않는다. */
  readonly isPractice: boolean;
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
 * 신분증을 알아보고 가린 다음, 응시자가 확인하면 올린다. 확인하는 동안 가린 사진의 얼굴을 시작 전 얼굴 사진과 비교한다.
 * 찍은 사진은 이 화면의 메모리에만 있다. 올리거나 화면을 벗어나면 바로 버린다.
 */
export function IdCardStep({
  sessionId,
  isPractice,
  stream,
  isCameraLive,
  cameraControls,
  leaveLabel,
  onTakeOut,
  onLeave,
  onUploaded,
}: IdCardStepProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>('intro');
  /** 직접 찍을 때 고른 종류 */
  const [chosen, setChosen] = useState<IdCardKind | null>(null);
  const [taken, setTaken] = useState<TakenCard | null>(null);
  const photo = taken?.photo ?? null;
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
        setTaken(null);
        setMessage('화면을 벗어나 찍은 사진을 지웠습니다. 다시 찍어 주세요.');
      }
    }
    // 다른 앱에 가 있는 동안 올리지 못했으면 여기에서 버린다.
    discardWhenHidden();
    document.addEventListener('visibilitychange', discardWhenHidden);
    return () =>
      document.removeEventListener('visibilitychange', discardWhenHidden);
  }, [photo, isUploading]);

  function show(masked: HTMLCanvasElement, kind: IdCardKind): void {
    // 연습에서는 컴퓨터에서 찍은 얼굴 사진이 이 휴대폰으로 오지 않는다.
    const comparing = isPractice
      ? Promise.resolve(null)
      : compareWithFacePhoto(sessionId, masked);
    comparingRef.current = comparing;
    setMessage(null);
    setMatch(undefined);
    setTaken({ photo: masked, kind });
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
        '다음으로 넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
      );
      return;
    }
    // 그사이에 이 화면을 벗어났으면 사진은 이미 버렸다.
    if (masked.width > 0) {
      onUploaded();
    }
  }

  function shootManually(notice: string | null): void {
    setTaken(null);
    setMode('manual');
    setMessage(notice);
  }

  // 신분증을 꺼낸 다음에도 그만둘 수 있게 한다.
  const leaveButton = leaveLabel !== null && (
    <Button disabled={isUploading} onClick={onLeave}>
      {leaveLabel}
    </Button>
  );
  if (taken) {
    return (
      <IdCardReview
        photo={taken.photo}
        kind={taken.kind}
        isPractice={isPractice}
        isUploading={isUploading}
        matchMessage={
          isPractice
            ? '연습에서는 얼굴 사진과 비교하지 않습니다. 확인하면 이 사진을 버립니다.'
            : describeMatchToApplicant(match)
        }
        errorMessage={message}
        extraButtons={
          <>
            {mode === 'auto' && (
              <Button
                disabled={isUploading}
                onClick={() => shootManually(null)}
              >
                직접 찍기
              </Button>
            )}
            {leaveButton}
          </>
        }
        onRetake={() => {
          setTaken(null);
          setMessage(null);
        }}
        onConfirm={() => {
          upload(taken.photo).catch(reportError);
        }}
      />
    );
  }
  if (mode === 'auto') {
    return (
      <IdCardReader
        stream={stream}
        isCameraLive={isCameraLive}
        message={message}
        controls={
          <>
            <Button onClick={() => shootManually(null)}>직접 찍기</Button>
            {cameraControls}
            {leaveButton}
          </>
        }
        onRead={show}
        onFailed={() =>
          shootManually(
            '이 휴대폰에서 신분증을 인식하지 못했습니다. 종류를 골라 직접 찍어 주세요.',
          )
        }
      />
    );
  }
  if (mode === 'manual' && chosen !== null) {
    return (
      <IdCardCamera
        stream={stream}
        videoRef={videoRef}
        layout={ID_CARD_LAYOUTS[chosen]}
        guide={
          <>
            <h1 className="title-page">틀에 맞춰 찍어 주세요</h1>
            <p className="mt-2 leading-[1.7]">
              {ID_CARD_LAYOUTS[chosen].name} 앞면을 밝은 곳에서 찍어 주세요.
              어두운 자리는 찍는 순간 검게 칠합니다.
            </p>
            <p role="alert" className="text-chat mt-2 text-red empty:hidden">
              {message ??
                (stream && !isCameraLive
                  ? '카메라가 멈췄습니다. 돌아오지 않으면 카메라를 다시 켜 주세요.'
                  : null)}
            </p>
          </>
        }
      >
        <Button
          variant="primary"
          size="large"
          className="mt-4 w-full landscape-phone:mt-3"
          disabled={!stream || !isCameraLive}
          onClick={() => {
            const video = videoRef.current;
            if (video && video.videoWidth > 0) {
              show(takeMaskedPhoto(video, chosen), chosen);
            }
          }}
        >
          찍기
        </Button>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {cameraControls}
          <Button
            onClick={() => {
              setChosen(null);
              setMessage(null);
            }}
          >
            신분증 다시 고르기
          </Button>
          {leaveButton}
        </div>
      </IdCardCamera>
    );
  }
  if (mode === 'manual') {
    return (
      <>
        <h1 className="title-page">어떤 신분증인가요?</h1>
        <p role="alert" className="mt-2 leading-[1.7] empty:hidden">
          {message}
        </p>
        <div className="mt-6 grid gap-2.5">
          {KINDS.map((option, index) => (
            <Button
              key={option}
              variant={index === 0 ? 'primary' : 'secondary'}
              size="large"
              onClick={() => {
                setChosen(option);
                setMessage(null);
              }}
            >
              {ID_CARD_LAYOUTS[option].name} 찍기
            </Button>
          ))}
          <Button
            size="large"
            onClick={() => {
              setMode('auto');
              setMessage(null);
            }}
          >
            자동으로 찍기
          </Button>
          {leaveButton}
        </div>
      </>
    );
  }
  return (
    <>
      <h1 className="title-page">신분증을 준비해 주세요</h1>
      <p className="mt-2 leading-[1.7]">
        주민등록증이나 운전면허증을 비추면 저절로 찍고, 주소 같은 정보를 검게
        칠합니다. 가리기 전의 사진은 저장하지 않고, 어디로도 보내지 않습니다.
      </p>
      <MoreDetails summary="가리는 정보와 쓰는 곳 보기" className="mt-3">
        <ul className="grid list-disc gap-1.5 ps-5">
          <li>모두 가리는 것: {HIDDEN_ON_ALL.join(', ')}</li>
          <li>운전면허증에서 더 가리는 것: {HIDDEN_ON_DRIVER.join(', ')}</li>
          <li>
            {isPractice && '실제 시험에서는 '}이 휴대폰이 신분증의 사진과 시작
            전 얼굴 사진을 비교하고, 같은 사람인지는 담당자가 직접 보고
            판단합니다.
          </li>
        </ul>
      </MoreDetails>
      <div className="mt-6 grid gap-2.5">
        <Button
          variant="primary"
          size="large"
          onClick={() => {
            setMode('auto');
            onTakeOut();
          }}
        >
          신분증 비추기
        </Button>
        {leaveLabel !== null && (
          <Button size="large" onClick={onLeave}>
            {leaveLabel}
          </Button>
        )}
      </div>
    </>
  );
}
