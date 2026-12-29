'use client';

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CardOutline } from '../vision/card-outline';
import type { CardReading } from '../vision/id-card-reader';
import { readCard } from '../vision/phone-vision';
import { StepHeading } from '../phone/step-heading';
import { IdCardCamera } from './id-card-camera';
import {
  type MaskedCard,
  takeReadingArea,
  toPhotoCanvas,
} from './id-card-photo';

/** 한 장면을 읽은 다음 쉬는 시간. 손이 흔들리는지 알 수 있을 만큼 벌린다. */
const PAUSE_MS = 120;
/** 이만큼 찾지 못하면 다른 방법을 알려 준다. */
const SLOW_MS = 6000;
/** 주민등록번호 줄을 이만큼 찾지 못하면 넓게 가려서 찍는다. */
const MAX_UNCLEAR_COUNT = 8;

type ReaderStatus = 'preparing' | Exclude<CardReading['status'], 'read'>;

interface IdCardReaderProps {
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  /** 다시 찍게 된 까닭 */
  readonly message: string | null;
  readonly controls: ReactNode;
  /** 가린 사진만 넘긴다. */
  readonly onRead: (card: MaskedCard) => void;
  /** 이 휴대폰에서 인식하지 못할 때 부른다. */
  readonly onFailed: () => void;
}

/** 카드를 비추면 저절로 찍는다. 이 휴대폰 안에서 카드와 종류를 알아보고 가린다. */
export function IdCardReader({
  stream,
  isCameraLive,
  message,
  controls,
  onRead,
  onFailed,
}: IdCardReaderProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<ReaderStatus>('preparing');
  const [isSlow, setIsSlow] = useState(false);
  const notifyRead = useEffectEvent(onRead);
  const notifyFailed = useEffectEvent(onFailed);

  const isPrepared = status !== 'preparing';
  useEffect(() => {
    if (!isPrepared) {
      return;
    }
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [isPrepared]);

  useEffect(() => {
    if (!stream || !isCameraLive) {
      return;
    }
    let isClosed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let previous: CardOutline | null = null;
    let unclearCount = 0;

    async function read(): Promise<void> {
      const video = videoRef.current;
      if (video && video.videoWidth > 0) {
        const reading = await readCard(await takeReadingArea(video), {
          previous,
          canMaskWidely: unclearCount >= MAX_UNCLEAR_COUNT,
        });
        if (isClosed) {
          if (reading?.status === 'read') {
            reading.image.close();
          }
          return;
        }
        if (!reading) {
          notifyFailed();
          return;
        }
        if (reading.status === 'read') {
          notifyRead({
            photo: toPhotoCanvas(reading.image),
            masking: reading.masking,
          });
          return;
        }
        if (reading.status === 'unclear') {
          unclearCount++;
        }
        previous = reading.status === 'searching' ? null : reading.outline;
        setStatus(reading.status);
      }
      timer = setTimeout(readNext, PAUSE_MS);
    }

    function readNext(): void {
      read().catch((error: unknown) => {
        reportError(error);
        if (!isClosed) {
          notifyFailed();
        }
      });
    }

    readNext();
    return () => {
      isClosed = true;
      clearTimeout(timer);
    };
  }, [stream, isCameraLive]);

  return (
    <IdCardCamera
      stream={stream}
      videoRef={videoRef}
      layout={null}
      guide={
        <>
          <StepHeading step="id-card">신분증을 틀에 맞춰 주세요</StepHeading>
          <p className="mt-1 leading-[1.7]">앞면을 비추면 저절로 찍습니다.</p>
          <p role="alert" className="text-chat mt-2 text-red-ink empty:hidden">
            {message ??
              (stream && !isCameraLive
                ? '카메라가 멈췄습니다. 돌아오지 않으면 카메라를 다시 켜 주세요.'
                : null)}
          </p>
        </>
      }
    >
      <p
        role="status"
        className="mt-4 leading-[1.7] font-semibold text-ink landscape-phone:mt-3"
      >
        {describeStatus(status)}
      </p>
      {isSlow && (
        <p className="mt-1 leading-[1.7]">
          잘 찍히지 않으면 카드와 색이 다른 바탕 위에 놓거나, ‘직접 찍기’를 눌러
          주세요.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">{controls}</div>
    </IdCardCamera>
  );
}

function describeStatus(status: ReaderStatus): string {
  switch (status) {
    case 'preparing':
      return '인식할 준비를 하고 있습니다.';
    case 'searching':
      return '카드의 네 변이 모두 보이게 해 주세요.';
    case 'moving':
      return '찾았습니다. 그대로 잠시만 계세요.';
    case 'unknown':
      return '신분증의 얼굴 사진이 보이지 않습니다. 앞면인지, 손가락이나 빛이 가리지 않는지 봐 주세요.';
    case 'unclear':
      return '글자가 흐립니다. 빛이 비치지 않게 기울이고 가만히 들어 주세요.';
    default:
      throw new Error(`처리하지 않은 상태: ${status satisfies never}`);
  }
}
