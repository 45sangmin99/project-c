'use client';

import { useEffect, useRef } from 'react';

interface PhonePreviewProps {
  readonly stream: MediaStream;
}

/** 녹화되는 그대로 보여 준다. 좌우를 뒤집거나 자르지 않는다. */
export function PhonePreview({ stream }: PhonePreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      muted
      playsInline
      aria-label="휴대폰 카메라"
      className="h-[46dvh] w-full rounded-control bg-ink object-contain landscape-phone:h-[calc(100dvh-24px)]"
    />
  );
}
