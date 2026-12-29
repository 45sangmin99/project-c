'use client';

import { useEffect, useRef } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { findNearbySegments, type PlaybackSegment } from './playback';
import { createVideoUrl } from './proctoring-api';

/** 이보다 많이 어긋나면 맞춘다. 자주 맞추면 재생이 끊겨 보인다. */
const MAX_DRIFT_SECONDS = 0.4;

export interface PlaybackClock {
  readonly positionMs: number;
  readonly isPlaying: boolean;
  readonly rate: number;
}

interface ChannelVideoProps {
  readonly sessionId: string;
  readonly name: string;
  readonly segments: readonly PlaybackSegment[];
  readonly clock: PlaybackClock;
  /** 방금 지나가 아직 올라오고 있는 구간인지 */
  readonly isArriving?: boolean;
}

/** 짧은 조각을 이어서 한 영상처럼 보여 준다. 다음 조각을 미리 받아 바뀔 때 끊기지 않게 한다. */
export function ChannelVideo({
  sessionId,
  name,
  segments,
  clock,
  isArriving = false,
}: ChannelVideoProps) {
  const { current, next } = findNearbySegments(segments, clock.positionMs);
  return (
    <figure className="m-0">
      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-control bg-ink">
        {[current, next].map(
          (segment) =>
            segment && (
              <SegmentVideo
                key={segment.id}
                src={segment.src ?? createVideoUrl(sessionId, segment.id)}
                label={name}
                startMs={segment.startMs}
                isCurrent={segment === current}
                clock={clock}
              />
            ),
        )}
        {!current && (
          <p className="text-cell text-on-fill">
            {isArriving ? '영상을 받고 있습니다' : '이 시간의 영상이 없습니다'}
          </p>
        )}
      </div>
      {/* 실시간 영상과 높이가 같아야 오갈 때 재생 막대가 움직이지 않는다. */}
      <figcaption className="text-caption mt-1.5 flex min-h-control-sm items-center">
        {name}
      </figcaption>
    </figure>
  );
}

interface SegmentVideoProps {
  readonly src: string;
  readonly label: string;
  readonly startMs: number;
  readonly isCurrent: boolean;
  readonly clock: PlaybackClock;
}

function SegmentVideo({
  src,
  label,
  startMs,
  isCurrent,
  clock: { positionMs, isPlaying, rate },
}: SegmentVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shouldPlay = isCurrent && isPlaying;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    if (shouldPlay) {
      // 받는 중에 멈추면 브라우저가 재생 요청을 취소한다. 다음에 다시 재생하므로 무시해도 된다.
      video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }, [shouldPlay]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  }, [rate]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isCurrent) {
      return;
    }
    const expected = (positionMs - startMs) / 1000;
    if (Math.abs(video.currentTime - expected) > MAX_DRIFT_SECONDS * rate) {
      video.currentTime = expected;
    }
  }, [positionMs, startMs, isCurrent, rate]);

  return (
    <video
      ref={videoRef}
      src={src}
      preload="auto"
      playsInline
      aria-label={label}
      className={joinClassNames(
        'absolute inset-0 size-full object-contain',
        !isCurrent && 'invisible',
      )}
    />
  );
}
