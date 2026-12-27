'use client';

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Button } from '../../ui/button';
import { CaptureLayout } from '../phone/capture-layout';
import {
  ID_CARD_LAYOUTS,
  type IdCardKind,
  MAX_WIDENING,
} from './id-card-layout';
import { paintMask, type Point, widenMasks } from './id-card-photo';

interface IdCardReviewProps {
  readonly photo: HTMLCanvasElement;
  readonly kind: IdCardKind;
  readonly isUploading: boolean;
  /** 얼굴 사진과 비교한 결과 */
  readonly matchMessage: string;
  readonly errorMessage: string | null;
  readonly leaveButton: ReactNode;
  readonly onRetake: () => void;
  readonly onConfirm: () => void;
}

/** 올라갈 사진을 그대로 보여 준다. 손가락으로 칠하면 사진의 픽셀이 바로 바뀐다. */
export function IdCardReview({
  photo,
  kind,
  isUploading,
  matchMessage,
  errorMessage,
  leaveButton,
  onRetake,
  onConfirm,
}: IdCardReviewProps) {
  const [isChecked, setIsChecked] = useState(false);
  const [widening, setWidening] = useState(0);
  return (
    <CaptureLayout
      guide={
        <>
          <h1 className="title-page">가려진 사진을 확인해 주세요</h1>
          <p role="status" className="mt-2 leading-[1.7]">
            이 모습 그대로 올라갑니다. 덜 가려진 곳은 손가락으로 문질러 칠하고,
            두 손가락으로 벌려 크게 볼 수 있습니다.{' '}
            <strong className="font-semibold text-ink">
              카드가 틀에서 벗어났거나 기울었거나 거꾸로면 다시 찍어 주세요.
            </strong>
          </p>
        </>
      }
      media={<PaintablePhoto photo={photo} isDisabled={isUploading} />}
    >
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button
          disabled={isUploading || widening === MAX_WIDENING}
          onClick={() => {
            widenMasks(photo, kind, widening + 1);
            setWidening(widening + 1);
          }}
        >
          가린 자리 넓히기
        </Button>
        <span role="status" className="text-chat">
          {widening === 0
            ? '이름까지 가려질 수 있습니다.'
            : `${widening}번 넓혔습니다. 되돌리려면 다시 찍어 주세요.`}
        </span>
      </div>
      <ul className="mt-4 grid gap-1 leading-[1.7]">
        {ID_CARD_LAYOUTS[kind].hidden.map((item) => (
          <li key={item} className="flex gap-2.5">
            <span
              aria-hidden="true"
              className="mt-[7px] h-3 w-5 shrink-0 bg-ink"
            />
            {item}
          </li>
        ))}
      </ul>
      <label className="mt-4 flex cursor-pointer items-start gap-[13px] rounded-control border border-control-border-hover px-[18px] py-[15px] has-checked:border-blue has-checked:bg-blue-selected">
        <input
          type="checkbox"
          className="mt-0.5! size-5!"
          checked={isChecked}
          disabled={isUploading}
          onChange={(event) => setIsChecked(event.target.checked)}
        />
        <strong className="font-semibold text-ink">
          가려야 할 정보가 모두 가려졌습니다
        </strong>
      </label>
      <p role="status" className="mt-4 leading-[1.7]">
        {matchMessage}
      </p>
      <p role="alert" className="text-chat mt-3 text-red empty:hidden">
        {errorMessage}
      </p>
      <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2.5">
        <Button size="large" disabled={isUploading} onClick={onRetake}>
          다시 찍기
        </Button>
        <Button
          variant="primary"
          size="large"
          disabled={!isChecked || isUploading}
          onClick={onConfirm}
        >
          {isUploading ? '올리는 중' : '가린 사진 올리기'}
        </Button>
      </div>
      <div className="mt-2.5 grid empty:hidden">{leaveButton}</div>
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
