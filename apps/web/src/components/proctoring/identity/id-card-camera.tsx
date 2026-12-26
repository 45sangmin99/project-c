'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from '../../ui/button';
import { raiseResolution } from './camera-resolution';
import {
  findCardFrame,
  type IdCardLayout,
  type Rect,
  type Size,
} from './id-card-layout';

/** 틀 바깥에 보여 줄 여백. 카드 너비에 대한 비율이다. */
const MARGIN_SCALE = 0.04;

interface IdCardCameraProps {
  readonly stream: MediaStream | null;
  readonly layout: IdCardLayout;
  readonly isReady: boolean;
  readonly onShoot: (video: HTMLVideoElement) => void;
}

/** 카메라 화면에서 카드의 틀 부근만 크게 보여 준다. 틀 안에 보이는 것이 그대로 찍힌다. */
export function IdCardCamera({
  stream,
  layout,
  isReady,
  onShoot,
}: IdCardCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<Size | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
    return stream ? raiseResolution(stream) : undefined;
  }, [stream]);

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
  }, []);

  const view = camera && findView(camera);
  return (
    <>
      <div
        className="relative -mx-[18px] mt-4 aspect-[86/54] overflow-hidden bg-ink"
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
        {camera && view && (
          <div
            aria-hidden="true"
            className="absolute rounded-panel outline-2 outline-on-fill"
            style={toPercent(findCardFrame(camera), view)}
          >
            <span
              className="absolute border border-dashed border-on-fill"
              style={toPercent(layout.portrait, { width: 1, height: 1 })}
            />
            {layout.masks.map(({ label, area }) => (
              <span
                key={label}
                className="text-micro absolute grid place-items-center overflow-hidden bg-ink/65 text-center text-on-fill"
                style={toPercent(area, { width: 1, height: 1 })}
              >
                {label}
              </span>
            ))}
          </div>
        )}
      </div>
      <Button
        variant="primary"
        size="large"
        className="mt-4 w-full"
        disabled={!camera || !stream || !isReady}
        onClick={() => {
          if (videoRef.current) {
            onShoot(videoRef.current);
          }
        }}
      >
        찍기
      </Button>
    </>
  );
}

/** 카메라 화면에서 보여 줄 자리 */
function findView(camera: Size): Rect {
  const frame = findCardFrame(camera);
  const margin = frame.width * MARGIN_SCALE;
  const x = Math.max(0, frame.x - margin);
  const y = Math.max(0, frame.y - margin);
  return {
    x,
    y,
    width: camera.width - 2 * x,
    height: camera.height - 2 * y,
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
