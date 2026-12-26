'use client';

import { useEffect, type ReactNode, type RefObject } from 'react';
import { raiseResolution } from '../identity/camera-resolution';

interface StepCameraProps {
  readonly stream: MediaStream | null;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** 화면 위에 겹쳐 그릴 것 */
  readonly children?: ReactNode;
}

/** 찍히는 그대로 보여 준다. 좌우를 뒤집거나 자르지 않는다. */
export function StepCamera({ stream, videoRef, children }: StepCameraProps) {
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream, videoRef]);

  return (
    <div className="mt-4 grid min-h-[30dvh] place-items-center overflow-hidden rounded-control bg-ink [@media(orientation:landscape)_and_(max-height:500px)]:mt-0">
      <div className="relative">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label="휴대폰 카메라"
          className="block max-h-[52dvh] max-w-full [@media(orientation:landscape)_and_(max-height:500px)]:max-h-[calc(100dvh-24px)]"
        />
        {children}
      </div>
    </div>
  );
}

/** 찍는 화면을 열어 둔 동안 해상도를 높인다. 녹화하는 도중에 바꾸지 않도록 화면마다 한 번만 부른다. */
export function useRaisedResolution(stream: MediaStream | null): void {
  useEffect(() => (stream ? raiseResolution(stream) : undefined), [stream]);
}
