import { IconVolume, IconVolumeOff } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';

interface LiveVideoProps {
  readonly name: string;
  readonly video: MediaStreamTrack;
  readonly audio?: MediaStreamTrack;
}

/** 응시자의 기기에서 지금 오는 영상. 소리는 담당자가 켤 때만 낸다. */
export function LiveVideo({ name, video, audio }: LiveVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isMuted, setIsMuted] = useState(true);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) {
      return;
    }
    element.srcObject = new MediaStream(audio ? [video, audio] : [video]);
    // 화면을 바로 떠나면 브라우저가 재생을 취소한다.
    element.play().catch(() => undefined);
    return () => {
      element.srcObject = null;
    };
  }, [video, audio]);

  return (
    <figure className="m-0">
      <div className="aspect-video overflow-hidden rounded-control bg-ink">
        <video
          ref={videoRef}
          muted={isMuted}
          playsInline
          aria-label={`${name} 실시간 영상`}
          className="size-full object-contain"
        />
      </div>
      <figcaption className="text-caption mt-1.5 flex min-h-control-sm items-center justify-between gap-2">
        <span>
          {name} <span className="font-semibold text-red">실시간</span>
        </span>
        {audio && (
          <Button size="small" onClick={() => setIsMuted(!isMuted)}>
            <Icon icon={isMuted ? IconVolumeOff : IconVolume} size={14} />
            {isMuted ? '소리 켜기' : '소리 끄기'}
          </Button>
        )}
      </figcaption>
    </figure>
  );
}
