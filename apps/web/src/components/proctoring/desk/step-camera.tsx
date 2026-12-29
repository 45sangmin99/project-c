'use client';

import { useEffect, type ReactNode, type RefObject } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { raiseResolution } from '../identity/camera-resolution';
import { usePhone } from '../phone/phone-session';

interface StepCameraProps {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** 화면 위에 겹쳐 그릴 것 */
  readonly children?: ReactNode;
}

/**
 * 찍히는 곳을 자르지 않고 모두 보여 준다. 앞면 카메라는 거울처럼 보이게 화면에서만 좌우를 뒤집는다. 사진과 영상은
 * 담당자가 볼 수 있게 뒤집지 않은 그대로 남는다.
 */
export function StepCamera({ videoRef, children }: StepCameraProps) {
  const { stream, facing } = usePhone();
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream, videoRef]);

  return (
    <div className="relative -mx-[18px] min-h-[30dvh] flex-1 overflow-hidden bg-ink landscape-phone:mx-0 landscape-phone:h-[calc(100dvh-24px)] landscape-phone:flex-none landscape-phone:rounded-control">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        aria-label="휴대폰 카메라"
        className={joinClassNames(
          'absolute inset-0 size-full object-contain',
          facing === 'user' && '-scale-x-100',
        )}
      />
      {children}
    </div>
  );
}

/** 찍는 화면을 열어 둔 동안 해상도를 높인다. 녹화하는 도중에 바꾸지 않도록 화면마다 한 번만 부른다. */
export function useRaisedResolution(stream: MediaStream | null): void {
  useEffect(() => (stream ? raiseResolution(stream) : undefined), [stream]);
}
