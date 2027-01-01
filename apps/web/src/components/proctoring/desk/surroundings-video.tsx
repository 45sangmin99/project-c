'use client';

import type { FoundObject } from '@project-c/contracts';
import { useRef, useState } from 'react';
import { OBJECT_NAMES } from './desk-labels';
import { ObjectBoxes } from './object-boxes';

interface SurroundingsVideoProps {
  readonly src: string;
  readonly objects: readonly FoundObject[];
  readonly onError: () => void;
}

/** 찾은 장면을 누르면 그때로 옮겨 멈추고 자리를 표시한다. 다시 재생하면 표시를 지운다. */
export function SurroundingsVideo({
  src,
  objects,
  onError,
}: SurroundingsVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [shownMs, setShownMs] = useState<number | null>(null);
  const times = [...new Set(objects.map(({ atMs = 0 }) => atMs))].sort(
    (a, b) => a - b,
  );
  const findAt = (time: number) =>
    objects.filter(({ atMs = 0 }) => atMs === time);

  function show(time: number): void {
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = time / 1000;
      setShownMs(time);
    }
  }

  return (
    <>
      <div className="grid place-items-center overflow-hidden rounded-control bg-ink">
        <div className="relative">
          <video
            ref={videoRef}
            src={src}
            controls
            muted
            playsInline
            preload="auto"
            aria-label="지원자가 찍은 주변 영상"
            className="block max-h-[60dvh] max-w-full"
            onPlay={() => setShownMs(null)}
            onError={onError}
          />
          {shownMs !== null && <ObjectBoxes objects={findAt(shownMs)} />}
        </div>
      </div>
      {times.length > 0 && (
        <ul className="mt-3 divide-y divide-line-row border-y border-line">
          {times.map((time) => (
            <li key={time}>
              <button
                type="button"
                aria-pressed={shownMs === time}
                className="flex min-h-11 w-full items-center gap-4 text-start text-ink hover:bg-soft aria-pressed:bg-blue-selected"
                onClick={() => show(time)}
              >
                <span className="w-12 ps-2 tabular-nums">
                  {(time / 1000).toFixed(0)}초
                </span>
                {describeNames(findAt(time))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** 예: 다른 사람 1, 물건 3 */
function describeNames(objects: readonly FoundObject[]): string {
  const names = [...new Set(objects.map(({ name }) => name))];
  return names
    .map((name) => {
      const count = objects.filter((found) => found.name === name).length;
      return `${OBJECT_NAMES[name]} ${count}`;
    })
    .join(', ');
}
