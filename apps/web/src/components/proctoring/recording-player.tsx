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
import { LiveVideo } from './live/live-video';
import { useHasFrames, useLive } from './live/use-live';
import type { LiveStatus } from './live/watch-live';
import {
  createPlayback,
  findLatestPosition,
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
  const canWatchLive = record.isInProgress && record.endedAt === null;
  const videosRef = useRef<HTMLDivElement>(null);
  /** 지금 모습을 따라간다. 실시간 영상이 오지 않는 자리에는 조금 늦은 녹화 영상을 보여 준다. */
  const [isFollowing, setIsFollowing] = useState(
    canWatchLive && sceneKey === null,
  );
  /** 처음 볼 장면. 판단하지 않은 것이 있으면 그것부터 본다. */
  const [currentKey, setCurrentKey] = useState(() =>
    isFollowing ? undefined : findFirstScene(playback, sceneKey)?.key,
  );
  const [positionMs, setPositionMs] = useState(() =>
    isFollowing
      ? findLatestPosition(playback)
      : findVisiblePosition(
          playback,
          getLeadPosition(findFirstScene(playback, sceneKey)?.startMs ?? 0),
        ),
  );
  const [isPlaying, setIsPlaying] = useState(isFollowing);
  const [rate, setRate] = useState<Rate>('1');
  /** 따라갈 때는 다음 영상이 올라올 때까지 마지막 장면에서 기다린다. */
  const endMs = isFollowing
    ? Math.max(0, findLatestPosition(playback) - 1)
    : durationMs;
  const clock: PlaybackClock = {
    positionMs,
    isPlaying: isPlaying && positionMs < endMs,
    rate: Number(rate),
  };

  const isLiveEnabled = isFollowing && canWatchLive;
  const computer = useLive(record.id, 'computer', isLiveEnabled);
  const phone = useLive(record.id, 'phone', isLiveEnabled);
  const tracks = { ...computer.tracks, ...phone.tracks };
  const hasFrames: Readonly<Record<RecordingChannel, boolean>> = {
    screen: useHasFrames(tracks.screen),
    camera: useHasFrames(tracks.camera),
    phone: useHasFrames(tracks.phone),
  };

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - previous) * Number(rate);
      previous = now;
      setPositionMs((position) =>
        Math.max(position, Math.min(position + elapsed, endMs)),
      );
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isPlaying, rate, endMs]);

  useEffect(() => {
    if (!isFollowing && positionMs >= durationMs) {
      setIsPlaying(false);
    }
  }, [isFollowing, positionMs, durationMs]);

  useEffect(() => {
    // 응시가 끝났다. 보던 자리에 멈추고 검토하게 한다.
    if (!canWatchLive && isFollowing) {
      setIsFollowing(false);
      setIsPlaying(false);
    }
  }, [canWatchLive, isFollowing]);

  function togglePlaying(): void {
    if (positionMs >= durationMs) {
      setPositionMs(0);
    }
    setIsPlaying(!isPlaying);
  }

  function follow(): void {
    setCurrentKey(undefined);
    setRate('1');
    setPositionMs(findLatestPosition(playback));
    setIsFollowing(true);
    setIsPlaying(true);
  }

  function playFrom(startMs: number, key: string): void {
    setIsFollowing(false);
    setCurrentKey(key);
    setPositionMs(getLeadPosition(startMs));
    setIsPlaying(true);
    videosRef.current?.scrollIntoView({ block: 'nearest' });
  }

  function seek(nextMs: number): void {
    setIsFollowing(false);
    setPositionMs(nextMs);
  }

  function renderVideo(channel: RecordingChannel) {
    const track = tracks[channel];
    const name = CHANNEL_NAMES[channel];
    if (isFollowing && track && hasFrames[channel]) {
      return (
        <LiveVideo
          name={name}
          video={track}
          audio={channel === 'camera' ? tracks.microphone : undefined}
        />
      );
    }
    return (
      <ChannelVideo
        sessionId={record.id}
        name={isFollowing ? `${name} (늦은 녹화 영상)` : name}
        segments={segments[channel]}
        clock={clock}
      />
    );
  }

  const hasPhone = segments.phone.length > 0 || hasFrames.phone;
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
            {hasPhone && renderVideo('phone')}
          </div>
          <div className="mt-4 flex min-h-control flex-wrap items-center gap-x-4 gap-y-3">
            {isFollowing ? (
              <p role="status" className="text-cell text-ink">
                {describeLive(computer.status)}
              </p>
            ) : (
              <>
                <Button onClick={togglePlaying}>
                  <Icon
                    icon={
                      isPlaying ? IconPlayerPauseFilled : IconPlayerPlayFilled
                    }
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
                  options={RATES.map((value) => ({
                    value,
                    label: `${value}배`,
                  }))}
                  onChange={setRate}
                />
                {canWatchLive && (
                  <Button variant="primary" onClick={follow}>
                    실시간으로 보기
                  </Button>
                )}
              </>
            )}
          </div>
          <SceneTimeline playback={playback}>
            <input
              type="range"
              min={0}
              max={durationMs}
              step={1000}
              value={isFollowing ? durationMs : positionMs}
              aria-label="재생 위치"
              aria-valuetext={
                isFollowing ? '실시간' : formatPosition(positionMs)
              }
              className="m-0 w-full"
              onChange={(event) => seek(event.target.valueAsNumber)}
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

function describeLive(status: LiveStatus): string {
  switch (status) {
    case 'connecting':
      return '실시간으로 연결하고 있습니다. 그동안 조금 늦은 녹화 영상을 보여 줍니다.';
    case 'connected':
      return '응시 중인 모습을 실시간으로 보고 있습니다.';
    case 'busy':
      return '다른 화면에서 실시간으로 보고 있어 조금 늦은 녹화 영상을 보여 줍니다.';
    case 'failed':
      return '실시간으로 연결하지 못해 조금 늦은 녹화 영상을 보여 줍니다. 저절로 다시 연결합니다.';
    default:
      throw new Error(`처리하지 않은 상태: ${status satisfies never}`);
  }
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
