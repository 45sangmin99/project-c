import type { ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { Playback, PlaybackRange } from '../playback';

interface SceneTimelineProps {
  readonly playback: Playback;
  /** 재생 위치를 옮기는 막대. 영상을 폐기했으면 없다. */
  readonly children?: ReactNode;
}

/** 재생 막대 아래 한 줄에 의심 장면과 영상이 끊긴 구간을 표시한다. 종류와 시각은 장면 목록에 글로 있다. */
export function SceneTimeline({
  playback: { durationMs, gaps, scenes, uncheckedFaces },
  children,
}: SceneTimelineProps) {
  const marks = [
    {
      label: '얼굴 확인 못 함',
      ranges: uncheckedFaces,
      className: 'border border-dashed border-muted bg-surface',
    },
    { label: '영상 끊김', ranges: gaps, className: 'bg-red' },
    {
      label: '의심 장면',
      ranges: scenes.filter(({ type }) => type !== 'recording-gap'),
      className: 'bg-retry-ink',
    },
  ].filter(({ ranges }) => ranges.length > 0);
  return (
    <div className="mt-3">
      {children}
      {/* 재생 막대의 손잡이가 움직이는 폭에 맞춰 양쪽을 조금 띄운다. */}
      <div
        aria-hidden="true"
        className="relative mx-2 mt-1 h-3 overflow-hidden rounded-small bg-track"
      >
        {marks.map(({ label, ranges, className }) =>
          ranges.map((range, index) => (
            <Mark
              key={`${label}:${index}`}
              range={range}
              durationMs={Math.max(1, durationMs)}
              className={className}
            />
          )),
        )}
      </div>
      {marks.length > 0 && (
        <ul
          aria-hidden="true"
          className="text-caption mx-2 mt-1.5 flex flex-wrap gap-x-4 gap-y-1"
        >
          {marks.map(({ label, className }) => (
            <li key={label} className="flex items-center gap-1.5">
              <span
                className={joinClassNames('size-2.5 rounded-small', className)}
              />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface MarkProps {
  readonly range: PlaybackRange;
  readonly durationMs: number;
  readonly className: string;
}

function Mark({ range: { startMs, endMs }, durationMs, className }: MarkProps) {
  return (
    <span
      className={joinClassNames('absolute inset-y-0 min-w-1', className)}
      style={{
        // 끝에서 시작한 짧은 장면도 막대 밖으로 나가지 않게 한다.
        left: `min(${(startMs / durationMs) * 100}%, 100% - 4px)`,
        width: `${((endMs - startMs) / durationMs) * 100}%`,
      }}
    />
  );
}
