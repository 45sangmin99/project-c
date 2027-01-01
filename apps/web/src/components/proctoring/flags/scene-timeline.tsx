import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { formatPosition, type Playback, type PlaybackRange } from '../playback';
import { getSceneName } from './scene-text';

interface TimelineControl {
  readonly positionMs: number;
  /** 막대의 오른쪽 끝. 응시 중이면 지금이다. */
  readonly endMs: number;
  readonly isLive: boolean;
  readonly onSeek: (positionMs: number) => void;
  /** 방향키로 앞뒤로 옮길 때 */
  readonly onStep: (direction: -1 | 1) => void;
  readonly onSceneClick: (startMs: number, key: string) => void;
}

interface SceneTimelineProps {
  readonly playback: Playback;
  /** 영상을 폐기했으면 없다. */
  readonly control?: TimelineControl;
}

interface Mark extends PlaybackRange {
  readonly id: string;
  readonly name: string;
  readonly className: string;
  /** 누르면 볼 장면 */
  readonly sceneKey?: string;
}

/** 브라우저의 손잡이가 움직이는 폭에 맞춰 막대의 양쪽을 띄운다. */
const INSET_PX = 8;

/** 재생 막대. 의심 장면과 영상이 끊긴 구간을 막대에 표시한다. 같은 내용이 장면 목록에 글로 있다. */
export function SceneTimeline({ playback, control }: SceneTimelineProps) {
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const endMs = Math.max(1, control?.endMs ?? playback.durationMs);
  const marks = listMarks(playback);
  const toPercent = (positionMs: number) =>
    `${Math.min(100, (positionMs / endMs) * 100)}%`;
  const hovered =
    hoverMs === null
      ? undefined
      : marks.findLast(
          (mark) =>
            // 짧은 장면도 가리킬 수 있게 양쪽을 조금 넓힌다.
            hoverMs >= mark.startMs - endMs / 200 &&
            hoverMs <= mark.endMs + endMs / 200,
        );

  function handlePointerMove(event: PointerEvent<HTMLDivElement>): void {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const ratio =
      (event.clientX - left - INSET_PX) / Math.max(1, width - INSET_PX * 2);
    setHoverMs(Math.min(1, Math.max(0, ratio)) * endMs);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      control?.onStep(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }

  return (
    <div
      className="relative mt-2 h-6"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHoverMs(null)}
    >
      {control && (
        <input
          type="range"
          min={0}
          max={endMs}
          step={1000}
          value={control.isLive ? endMs : control.positionMs}
          aria-label="재생 위치"
          aria-valuetext={
            control.isLive ? '실시간' : formatPosition(control.positionMs)
          }
          className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
          onKeyDown={handleKeyDown}
          onChange={(event) => control.onSeek(event.target.valueAsNumber)}
        />
      )}
      <div
        className="pointer-events-none absolute inset-x-2 top-2 h-2 rounded-small bg-track peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-focus"
        aria-hidden="true"
      >
        {control && (
          <span
            className="absolute inset-y-0 left-0 rounded-small bg-blue-border"
            style={{
              width: control.isLive ? '100%' : toPercent(control.positionMs),
            }}
          />
        )}
        {marks.map(({ id, startMs, endMs: markEndMs, className }) => (
          <span
            key={id}
            className={joinClassNames('absolute inset-y-0 min-w-1', className)}
            style={{
              // 끝에서 시작한 짧은 장면도 막대 밖으로 나가지 않게 한다.
              left: `min(${toPercent(startMs)}, 100% - 4px)`,
              width: toPercent(markEndMs - startMs),
            }}
          />
        ))}
        {control && (
          <span
            className="absolute top-1/2 size-3.5 -translate-1/2 rounded-round border-2 border-surface bg-blue"
            style={{
              left: control.isLive ? '100%' : toPercent(control.positionMs),
            }}
          />
        )}
      </div>
      {/* 장면을 가리킬 때만 막대를 덮는다. 키보드로는 장면 목록에서 고른다. */}
      {control && hovered?.sceneKey !== undefined && (
        <div
          aria-hidden="true"
          className="absolute inset-0 cursor-pointer"
          onClick={() => {
            if (hovered.sceneKey !== undefined) {
              control.onSceneClick(hovered.startMs, hovered.sceneKey);
            }
          }}
        />
      )}
      {hoverMs !== null && (
        <span
          aria-hidden="true"
          className="text-caption pointer-events-none absolute bottom-full z-1 -translate-x-1/2 rounded-small bg-ink px-2 py-0.5 whitespace-nowrap text-on-fill tabular-nums"
          style={{ left: `clamp(48px, ${toPercent(hoverMs)}, 100% - 48px)` }}
        >
          {formatPosition(hoverMs)}
          {hovered && ` ${hovered.name}`}
        </span>
      )}
    </div>
  );
}

function listMarks({ gaps, scenes, uncheckedFaces }: Playback): Mark[] {
  return [
    ...uncheckedFaces.map((range) => ({
      ...range,
      id: `unchecked:${range.startMs}`,
      name: '얼굴 확인 못 함',
      className: 'border border-dashed border-muted bg-surface',
    })),
    ...gaps.map((gap) => ({
      startMs: gap.startMs,
      endMs: gap.endMs,
      id: `gap:${gap.channel}:${gap.startMs}`,
      name: '영상 끊김',
      className: 'bg-red',
    })),
    ...scenes
      .filter(({ type }) => type !== 'recording-gap')
      .flatMap((scene) =>
        // 되풀이한 장면은 사이를 비우고 하나씩 표시한다.
        (scene.repeats ?? [scene]).map(({ startMs, endMs }) => ({
          startMs,
          endMs,
          id: `${scene.key}:${startMs}`,
          name: getSceneName(scene),
          className: 'bg-retry-ink',
          sceneKey: scene.key,
        })),
      ),
  ];
}
