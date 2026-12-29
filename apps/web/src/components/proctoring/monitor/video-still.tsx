import { useEffect, useRef, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';

interface VideoStillProps {
  readonly src: string;
  readonly offsetMs: number;
  readonly label: string;
}

/**
 * 영상의 한순간을 그림으로 그린다. 그린 다음에는 영상을 놓아, 카드가 많아도 브라우저가 한꺼번에 열 수 있는
 * 영상의 수를 넘지 않게 한다.
 */
export function VideoStill({ src, offsetMs, label }: VideoStillProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );

  useEffect(() => {
    const video = document.createElement('video');
    const listening = new AbortController();
    const options = { once: true, signal: listening.signal };
    function release(): void {
      listening.abort();
      video.removeAttribute('src');
      video.load();
    }
    function draw(): void {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d')?.drawImage(video, 0, 0);
        setStatus('ready');
      }
      release();
    }
    function fail(): void {
      setStatus('failed');
      release();
    }
    setStatus('loading');
    video.muted = true;
    video.preload = 'auto';
    video.addEventListener(
      'loadeddata',
      () => {
        video.addEventListener('seeked', draw, options);
        video.currentTime = offsetMs / 1000;
      },
      options,
    );
    video.addEventListener('error', fail, options);
    video.src = src;
    return release;
  }, [src, offsetMs]);

  return (
    <>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        className={joinClassNames(
          'absolute inset-0 size-full object-contain',
          status !== 'ready' && 'invisible',
        )}
      />
      {status !== 'ready' && (
        <span className="text-caption text-on-fill">
          {status === 'loading' ? '불러오는 중' : '불러오지 못했습니다'}
        </span>
      )}
    </>
  );
}
