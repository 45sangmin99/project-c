'use client';

import type { ProctoringRecord, RecordingChannel } from '@project-c/contracts';
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Tabs } from '../ui/tabs';
import { ChannelVideo, type PlaybackClock } from './channel-video';
import { CHANNEL_NAMES } from './flags/scene-text';
import { SceneList } from './flags/scene-list';
import { SceneTimeline } from './flags/scene-timeline';
import {
  createPlayback,
  findVisiblePosition,
  formatPosition,
  type Playback,
} from './playback';

const TICK_MS = 100;
/** 장면이 시작되기 조금 전부터 보여 준다. */
const LEAD_MS = 5000;
const RATES = ['1', '2', '4'] as const;
type Rate = (typeof RATES)[number];

interface RecordingPlayerProps {
  readonly record: ProctoringRecord;
  /** 현황판의 카드에서 고른 장면. 늦게 온 영상으로 장면이 바뀌어 없으면 처음 볼 장면을 고른다. */
  readonly sceneKey: string | null;
}

export function RecordingPlayer({ record, sceneKey }: RecordingPlayerProps) {
  const playback = createPlayback(record);
  const { durationMs, segments } = playback;
  const videosRef = useRef<HTMLDivElement>(null);
  /** 처음 볼 장면. 판단하지 않은 것이 있으면 그것부터 본다. */
  const [currentKey, setCurrentKey] = useState(
    () => findFirstScene(playback, sceneKey)?.key,
  );
  const [positionMs, setPositionMs] = useState(() =>
    findVisiblePosition(
      playback,
      getLeadPosition(findFirstScene(playback, sceneKey)?.startMs ?? 0),
    ),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [rate, setRate] = useState<Rate>('1');
  const clock: PlaybackClock = { positionMs, isPlaying, rate: Number(rate) };

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - previous) * Number(rate);
      previous = now;
      setPositionMs((position) => Math.min(position + elapsed, durationMs));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isPlaying, rate, durationMs]);

  useEffect(() => {
    if (positionMs >= durationMs) {
      setIsPlaying(false);
    }
  }, [positionMs, durationMs]);

  function togglePlaying(): void {
    if (positionMs >= durationMs) {
      setPositionMs(0);
    }
    setIsPlaying(!isPlaying);
  }

  function playFrom(startMs: number, key: string): void {
    setCurrentKey(key);
    setPositionMs(getLeadPosition(startMs));
    setIsPlaying(true);
    videosRef.current?.scrollIntoView({ block: 'nearest' });
  }

  function renderVideo(channel: RecordingChannel) {
    return (
      <ChannelVideo
        sessionId={record.id}
        name={CHANNEL_NAMES[channel]}
        segments={segments[channel]}
        clock={clock}
      />
    );
  }

  // 영상을 보면서 바로 판단할 수 있게 넓으면 장면을 영상 옆에 두고, 영상의 높이 안에서 스크롤한다.
  return (
    <div className="@container mt-4">
      <div className="grid items-start gap-x-6 @min-[820px]:grid-cols-[minmax(0,1fr)_330px]">
        <div>
          <div
            ref={videosRef}
            className="grid scroll-mt-4 grid-cols-2 items-start gap-3"
          >
            <div className="col-span-2">{renderVideo('screen')}</div>
            {renderVideo('camera')}
            {segments.phone.length > 0 && renderVideo('phone')}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button onClick={togglePlaying}>
              <Icon
                icon={isPlaying ? IconPlayerPauseFilled : IconPlayerPlayFilled}
                size={16}
              />
              {isPlaying ? '멈추기' : '재생'}
            </Button>
            <span className="text-cell text-ink tabular-nums">
              {formatPosition(positionMs)} / {formatPosition(durationMs)}
            </span>
            <Tabs
              label="재생 속도"
              variant="chips"
              value={rate}
              options={RATES.map((value) => ({ value, label: `${value}배` }))}
              onChange={setRate}
            />
          </div>
          <SceneTimeline playback={playback}>
            <input
              type="range"
              min={0}
              max={durationMs}
              step={1000}
              value={positionMs}
              aria-label="재생 위치"
              aria-valuetext={formatPosition(positionMs)}
              className="m-0 w-full"
              onChange={(event) => setPositionMs(event.target.valueAsNumber)}
            />
          </SceneTimeline>
        </div>
        <div className="relative self-stretch @max-[820px]:mt-7">
          <div className="@min-[820px]:absolute @min-[820px]:inset-0 @min-[820px]:overflow-y-auto">
            <SceneList
              sessionId={record.id}
              playback={playback}
              currentKey={currentKey}
              onPlay={playFrom}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function findFirstScene(
  { scenes }: Playback,
  sceneKey: string | null,
): Playback['scenes'][number] | undefined {
  return (
    scenes.find(({ key }) => key === sceneKey) ??
    scenes.find(({ verdict }) => verdict === null) ??
    scenes[0]
  );
}

function getLeadPosition(startMs: number): number {
  return Math.max(0, startMs - LEAD_MS);
}
