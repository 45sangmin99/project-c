'use client';

import {
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { raiseResolution } from './camera-resolution';
import {
  findCardFrame,
  findReadingArea,
  type IdCardLayout,
  type Rect,
  type Size,
} from './id-card-layout';

/** 틀 바깥에 보여 줄 여백. 카드 너비에 대한 비율이다. */
const MARGIN_SCALE = 0.04;

interface IdCardCameraProps {
  readonly stream: MediaStream | null;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** 가릴 자리를 보여 줄 신분증. 자동으로 읽을 때는 종류를 아직 모르므로 null이다. */
  readonly layout: IdCardLayout | null;
  /** 찍는 방법. 휴대폰을 눕히면 카메라 화면의 옆에 놓는다. */
  readonly guide: ReactNode;
  /** 카메라 화면 아래에 놓을 버튼 */
  readonly children: ReactNode;
}

/** 카메라 화면에서 카드의 틀 부근만 크게 보여 준다. */
export function IdCardCamera({
  stream,
  videoRef,
  layout,
  guide,
  children,
}: IdCardCameraProps) {
  const [camera, setCamera] = useState<Size | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
    return stream ? raiseResolution(stream) : undefined;
  }, [stream, videoRef]);

  // 해상도를 높이거나 휴대폰을 돌리면 크기가 바뀐다.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    function readSize(): void {
      if (video && video.videoWidth > 0) {
        setCamera({ width: video.videoWidth, height: video.videoHeight });
      }
    }
    video.addEventListener('resize', readSize);
    video.addEventListener('loadedmetadata', readSize);
    return () => {
      video.removeEventListener('resize', readSize);
      video.removeEventListener('loadedmetadata', readSize);
    };
  }, [videoRef]);

  const place =
    camera && (layout ? findManualPlace(camera) : findAutoPlace(camera));
  const view = place?.view;
  return (
    // 눕힌 휴대폰은 높이가 낮으므로, 틀 전체와 찍기 버튼을 좌우로 나눠 한 화면에 넣는다.
    <div className="landscape-phone:grid landscape-phone:grid-cols-[auto_minmax(0,1fr)] landscape-phone:grid-rows-[auto_1fr] landscape-phone:gap-x-5">
      <div className="landscape-phone:col-start-2">{guide}</div>
      <div
        className="relative -mx-[18px] mt-4 aspect-[86/54] overflow-hidden bg-ink landscape-phone:col-start-1 landscape-phone:row-span-2 landscape-phone:row-start-1 landscape-phone:m-0 landscape-phone:w-[min(60vw,calc((100dvh-24px)*1.42))] landscape-phone:self-start"
        style={view ? { aspectRatio: view.width / view.height } : undefined}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label="신분증을 찍을 카메라"
          className="absolute max-w-none"
          style={
            camera && view
              ? placeCamera(camera, view)
              : { visibility: 'hidden' }
          }
        />
        {place && view && (
          <div
            aria-hidden="true"
            className="absolute rounded-panel outline-2 outline-on-fill"
            style={toPercent(place.frame, view)}
          >
            {layout && <MaskGuide layout={layout} />}
          </div>
        )}
      </div>
      <div className="landscape-phone:col-start-2">{children}</div>
    </div>
  );
}

/** 직접 맞춰 찍을 때 사진과 가릴 자리를 틀 안에 그린다. */
function MaskGuide({ layout }: { readonly layout: IdCardLayout }) {
  const card = { width: 1, height: 1 };
  return (
    <>
      <span
        className="absolute border border-dashed border-on-fill"
        style={toPercent(layout.portrait, card)}
      />
      {layout.exactMasks.map(({ label, area }) => (
        <span
          key={label}
          className="text-micro absolute grid place-items-center whitespace-nowrap bg-ink/65 text-center text-on-fill"
          style={toPercent(area, card)}
        >
          {label}
        </span>
      ))}
    </>
  );
}

interface CameraPlace {
  /** 카메라 화면에서 보여 줄 자리 */
  readonly view: Rect;
  readonly frame: Rect;
}

function findAutoPlace(camera: Size): CameraPlace {
  const { area, frame } = findReadingArea(camera);
  return { view: area, frame };
}

function findManualPlace(camera: Size): CameraPlace {
  const frame = findCardFrame(camera);
  const margin = frame.width * MARGIN_SCALE;
  const x = Math.max(0, frame.x - margin);
  const y = Math.max(0, frame.y - margin);
  return {
    frame,
    view: {
      x,
      y,
      width: camera.width - 2 * x,
      height: camera.height - 2 * y,
    },
  };
}

function placeCamera(camera: Size, view: Rect): CSSProperties {
  return toPercent({ x: 0, y: 0, ...camera }, view);
}

/** view에서 차지하는 자리를 백분율로 바꾼다. */
function toPercent(area: Rect, view: Partial<Rect> & Size): CSSProperties {
  return {
    left: `${((area.x - (view.x ?? 0)) / view.width) * 100}%`,
    top: `${((area.y - (view.y ?? 0)) / view.height) * 100}%`,
    width: `${(area.width / view.width) * 100}%`,
    height: `${(area.height / view.height) * 100}%`,
  };
}
