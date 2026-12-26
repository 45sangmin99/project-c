'use client';

import { useEffect, useRef } from 'react';

interface CameraPreviewProps {
  readonly stream: MediaStream;
}

const METER_INTERVAL_MS = 100;

/** 얼굴이 나오는지, 마이크에 소리가 들어오는지 응시자가 직접 확인한다. */
export function CameraPreview({ stream }: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const meterRef = useRef<HTMLMeterElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      // 소리가 없으면 모든 값이 128이다.
      const loudest = Math.max(
        ...samples.map((value) => Math.abs(value - 128)),
      );
      if (meterRef.current) {
        meterRef.current.value = loudest;
      }
    }, METER_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      context.close().catch(reportError);
    };
  }, [stream]);

  return (
    <div className="mt-4 max-w-[320px]">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        aria-label="내 웹캠"
        className="aspect-video w-full -scale-x-100 rounded-control bg-ink object-cover"
      />
      <label className="text-cell mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        마이크
        <meter ref={meterRef} min={0} max={64} className="h-2.5 w-full" />
      </label>
    </div>
  );
}
