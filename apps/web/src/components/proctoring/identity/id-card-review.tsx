'use client';

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Button } from '../../ui/button';
import { MoreDetails } from '../../ui/more-details';
import { CaptureLayout } from '../phone/capture-layout';
import { StepHeading } from '../phone/step-heading';
import { ID_CARD_LAYOUTS, type Masking, MAX_WIDENING } from './id-card-layout';
import { paintMask, type Point, widenMasks } from './id-card-photo';

interface IdCardReviewProps {
  readonly photo: HTMLCanvasElement;
  readonly masking: Masking;
  readonly isPractice: boolean;
  readonly isUploading: boolean;
  /** 얼굴 사진과 비교한 결과 */
  readonly matchMessage: string;
  readonly errorMessage: string | null;
  readonly extraButtons: ReactNode;
  readonly onRetake: () => void;
  readonly onConfirm: () => void;
}

/** 올라갈 사진을 그대로 보여 준다. 손가락으로 칠하면 사진의 픽셀이 바로 바뀐다. */
export function IdCardReview({
  photo,
  masking,
  isPractice,
  isUploading,
  matchMessage,
  errorMessage,
  extraButtons,
  onRetake,
  onConfirm,
}: IdCardReviewProps) {
  const [widening, setWidening] = useState(0);
  const { name, hidden } = ID_CARD_LAYOUTS[masking.kind];
  return (
    <CaptureLayout
      guide={
        <>
          <StepHeading step="id-card">잘 가려졌는지 봐 주세요</StepHeading>
          <p role="status" className="mt-1 leading-[1.7]">
            {name}에 맞춰 가렸습니다. 다른 신분증이면 다시 찍어 주세요.{' '}
            {masking.shift === null &&
              '주민등록번호 줄을 찾지 못해 생년월일까지 넓게 가렸습니다. '}
            <strong className="font-semibold text-ink">
              덜 가려진 곳은 손가락으로 문질러 주세요.
            </strong>
          </p>
        </>
      }
      media={<PaintablePhoto photo={photo} isDisabled={isUploading} />}
      action={
        <>
          <div className="grid grid-cols-[1fr_2fr] gap-2.5">
            <Button size="large" disabled={isUploading} onClick={onRetake}>
              다시 찍기
            </Button>
            <Button
              variant="primary"
              size="large"
              disabled={isUploading}
              onClick={onConfirm}
            >
              {isUploading
                ? '확인하는 중'
                : isPractice
                  ? '모두 가려졌습니다'
                  : '모두 가려졌습니다. 올리기'}
            </Button>
          </div>
          <div className="mt-2.5 grid gap-2.5 empty:hidden">{extraButtons}</div>
        </>
      }
    >
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button
          disabled={isUploading || widening === MAX_WIDENING}
          onClick={() => {
            widenMasks(photo, masking, widening + 1);
            setWidening(widening + 1);
          }}
        >
          가린 자리 넓히기
        </Button>
        <span role="status" className="text-chat">
          {widening === 0
            ? '생년월일과 이름까지 가려질 수 있습니다.'
            : `${widening}번 넓혔습니다. 되돌리려면 다시 찍어 주세요.`}
        </span>
      </div>
      <MoreDetails summary="가려져야 하는 정보 보기" className="mt-3">
        <ul className="grid gap-1 leading-[1.7]">
          {hidden.map((item) => (
            <li key={item} className="flex gap-2.5">
              <span
                aria-hidden="true"
                className="mt-[7px] h-3 w-5 shrink-0 bg-ink"
              />
              {item}
            </li>
          ))}
        </ul>
      </MoreDetails>
      <p role="status" className="text-chat mt-2">
        {matchMessage}
      </p>
      <p role="alert" className="text-chat mt-3 text-red-ink empty:hidden">
        {errorMessage}
      </p>
    </CaptureLayout>
  );
}

interface PaintablePhotoProps {
  readonly photo: HTMLCanvasElement;
  readonly isDisabled: boolean;
}

function PaintablePhoto({ photo, isDisabled }: PaintablePhotoProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  /** 손가락이 마지막으로 있던 자리. 대고 있지 않으면 null이다. */
  const lastPointRef = useRef<Point | null>(null);

  useEffect(() => {
    photo.className = 'block h-auto w-full';
    frameRef.current?.append(photo);
    return () => photo.remove();
  }, [photo]);

  function readPoint(event: PointerEvent): Point {
    const { left, top, width, height } = photo.getBoundingClientRect();
    return {
      x: ((event.clientX - left) / width) * photo.width,
      y: ((event.clientY - top) / height) * photo.height,
    };
  }

  function paintTo(event: PointerEvent): void {
    const last = lastPointRef.current;
    if (last && event.isPrimary) {
      const point = readPoint(event);
      paintMask(photo, last, point);
      lastPointRef.current = point;
    }
  }

  return (
    <div
      ref={frameRef}
      role="img"
      aria-label="가린 신분증 사진"
      className="-mx-[18px] touch-pinch-zoom select-none landscape-phone:mx-0"
      onPointerDown={(event) => {
        // 두 번째 손가락은 크게 보려는 것이므로 칠하지 않는다.
        lastPointRef.current =
          event.isPrimary && !isDisabled ? readPoint(event) : null;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={paintTo}
      onPointerUp={(event) => {
        paintTo(event);
        lastPointRef.current = null;
      }}
      onPointerCancel={() => {
        lastPointRef.current = null;
      }}
    />
  );
}
