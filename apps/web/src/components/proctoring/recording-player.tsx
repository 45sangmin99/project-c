'use client';

import type { ProctoringRecord, RecordingChannel } from '@project-c/contracts';
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerTrackNextFilled,
  IconRewindBackward10,
} from '@tabler/icons-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { Tabs } from '../ui/tabs';
import { ChannelVideo, type PlaybackClock } from './channel-video';
import { CHANNEL_NAMES } from './flags/scene-text';
import { SceneList } from './flags/scene-list';
import { SceneTimeline } from './flags/scene-timeline';
import { BUFFER_MS } from './live/live-buffer';
import { LiveVideo } from './live/live-video';
import { useHasFrames, useLive } from './live/use-live';
import { useLiveBuffer } from './live/use-live-buffer';
import type { LiveStatus } from './live/watch-live';
import {
  createPlayback,
  findLatestPosition,
  findNearbySegments,
  findVisiblePosition,
  formatPosition,
  mergeSegments,
  type Playback,
} from './playback';

const TICK_MS = 100;
/** 응시 중일 때 막대의 끝을 지금으로 옮기는 간격 */
const NOW_MS = 500;
/** 볼 수 있는 영상이 이만큼 남으면 받고 있던 조각을 끊는다. */
const CUT_AHEAD_MS = 1500;
/** 장면이 시작되기 조금 전부터 보여 준다. */
const LEAD_MS = 5000;
const RATES = ['1', '2', '4'] as const;
type Rate = (typeof RATES)[number];

/** 한 번에 되돌리거나 앞으로 가는 만큼 */
const STEP_MS = 10_000;
/** 이보다 가까이 따라잡으면 실시간으로 바꾼다. */
const CATCH_UP_MS = 3000;
/** 조각을 올리는 데 이만큼은 걸릴 수 있다. 그 안의 빈 곳은 받을 때까지 기다린다. */
const ARRIVING_MS = 30_000;
/** 연결된 다음 이때마다 기록을 다시 읽어, 응시자의 기기가 바로 올린 직전 장면을 받는다. */
const REFRESH_AFTER_MS = [1000, 2500, 5000];

interface RecordingPlayerProps {
  readonly record: ProctoringRecord;
  /** 현황판의 카드에서 고른 장면. 늦게 온 영상으로 장면이 바뀌어 없으면 처음 볼 장면을 고른다. */
  readonly sceneKey: string | null;
  readonly onRefresh: () => Promise<unknown>;
}

export function RecordingPlayer({
  record,
  sceneKey,
  onRefresh,
}: RecordingPlayerProps) {
  const recorded = createPlayback(record);
  const canWatchLive = record.isInProgress && record.endedAt === null;
  const videosRef = useRef<HTMLDivElement>(null);
  /** 지금 모습을 따라간다. 실시간 영상이 오지 않는 자리에는 조금 늦은 녹화 영상을 보여 준다. */
  const [isFollowing, setIsFollowing] = useState(
    canWatchLive && sceneKey === null,
  );
  /** 처음 볼 장면. 판단하지 않은 것이 있으면 그것부터 본다. */
  const [currentKey, setCurrentKey] = useState(() =>
    isFollowing ? undefined : findFirstScene(recorded, sceneKey)?.key,
  );
  const [positionMs, setPositionMs] = useState(() =>
    isFollowing
      ? findLatestPosition(recorded)
      : findVisiblePosition(
          recorded,
          getLeadPosition(findFirstScene(recorded, sceneKey)?.startMs ?? 0),
        ),
  );
  const [isPlaying, setIsPlaying] = useState(isFollowing);
  const [rate, setRate] = useState<Rate>('1');
  /** 멀리 되돌려 보는 동안에는 응시자가 영상을 보내지 않게 한다. */
  const [isNearLive, setIsNearLive] = useState(isFollowing);

  const isLiveEnabled = canWatchLive && isNearLive;
  const computer = useLive(record.id, 'computer', isLiveEnabled);
  const phone = useLive(record.id, 'phone', isLiveEnabled);
  const tracks = { ...computer.tracks, ...phone.tracks };
  const hasFrames: Readonly<Record<RecordingChannel, boolean>> = {
    screen: useHasFrames(tracks.screen),
    camera: useHasFrames(tracks.camera),
    phone: useHasFrames(tracks.phone),
  };

  const clockOffsetRef = useRef(0);
  const clockOffsetMs = computer.clockOffsetMs ?? phone.clockOffsetMs;
  useEffect(() => {
    if (clockOffsetMs !== null) {
      clockOffsetRef.current = clockOffsetMs;
    }
  }, [clockOffsetMs]);
  const getLivePosition = () =>
    Date.now() + clockOffsetRef.current - Date.parse(record.startedAt);
  const buffer = useLiveBuffer(tracks, hasFrames, getLivePosition);
  const segments = {
    screen: mergeSegments(recorded.segments.screen, buffer.segments.screen),
    camera: mergeSegments(recorded.segments.camera, buffer.segments.camera),
    phone: mergeSegments(recorded.segments.phone, buffer.segments.phone),
  };
  const playback: Playback = { ...recorded, segments };
  const [nowMs, setNowMs] = useState(recorded.durationMs);
  const endMs = canWatchLive
    ? Math.max(nowMs, recorded.durationMs)
    : recorded.durationMs;
  /** 따라갈 때는 다음 영상이 올라올 때까지 마지막 장면에서 기다린다. */
  const stopMs = isFollowing
    ? Math.max(0, findLatestPosition(recorded) - 1)
    : endMs;
  const isArriving =
    canWatchLive &&
    !isFollowing &&
    endMs - positionMs < ARRIVING_MS &&
    !Object.values(segments).some(
      (channel) => findNearbySegments(channel, positionMs).current,
    );
  const canAdvance = isPlaying && !isArriving;
  const clock: PlaybackClock = {
    positionMs,
    isPlaying: canAdvance && positionMs < stopMs,
    rate: Number(rate),
  };

  useEffect(() => {
    if (!canAdvance) {
      return;
    }
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - previous) * Number(rate);
      previous = now;
      setPositionMs((position) =>
        Math.max(position, Math.min(position + elapsed, stopMs)),
      );
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [canAdvance, rate, stopMs]);

  const followNow = useEffectEvent(() => {
    const livePositionMs = getLivePosition();
    setNowMs(livePositionMs);
    if (isFollowing) {
      return;
    }
    const behindMs = livePositionMs - positionMs;
    setIsNearLive(behindMs < BUFFER_MS);
    if (isPlaying && behindMs < CATCH_UP_MS) {
      follow();
      return;
    }
    // 담아 둔 영상을 곧 다 보면 지금까지 받은 것을 이어 볼 수 있게 한다.
    const bufferedEndMs = findLatestPosition({ segments });
    if (
      behindMs < BUFFER_MS &&
      bufferedEndMs - positionMs < CUT_AHEAD_MS * Number(rate)
    ) {
      buffer.cut();
    }
  });
  useEffect(() => {
    if (!canWatchLive) {
      return;
    }
    followNow();
    const timer = setInterval(() => followNow(), NOW_MS);
    return () => clearInterval(timer);
  }, [canWatchLive]);

  const refresh = useEffectEvent(() => {
    onRefresh().catch(reportError);
  });
  const isConnected =
    computer.status === 'connected' || phone.status === 'connected';
  useEffect(() => {
    if (!isConnected) {
      return;
    }
    const timers = REFRESH_AFTER_MS.map((delayMs) =>
      setTimeout(() => refresh(), delayMs),
    );
    return () => timers.forEach(clearTimeout);
  }, [isConnected]);

  useEffect(() => {
    if (!canWatchLive && positionMs >= recorded.durationMs) {
      setIsPlaying(false);
    }
  }, [canWatchLive, positionMs, recorded.durationMs]);

  useEffect(() => {
    // 응시가 끝났다. 보던 자리에 멈추고 검토하게 한다.
    if (!canWatchLive && isFollowing) {
      setIsFollowing(false);
      setIsPlaying(false);
    }
  }, [canWatchLive, isFollowing]);

  function follow(): void {
    setCurrentKey(undefined);
    setRate('1');
    setPositionMs(findLatestPosition(recorded));
    setIsFollowing(true);
    setIsNearLive(true);
    setIsPlaying(true);
  }

  /** 실시간으로 보다가 되돌리면 지금까지 받은 영상부터 바로 볼 수 있게 한다. */
  function seek(nextMs: number): void {
    buffer.cut();
    setIsFollowing(false);
    setPositionMs(Math.min(Math.max(0, nextMs), endMs));
  }

  function step(direction: -1 | 1): void {
    const from = isFollowing ? getLivePosition() : positionMs;
    if (direction === 1 && isFollowing) {
      return;
    }
    seek(from + direction * STEP_MS);
  }

  function togglePlaying(): void {
    if (isFollowing) {
      seek(getLivePosition());
      setIsPlaying(false);
      return;
    }
    if (!canWatchLive && positionMs >= recorded.durationMs) {
      setPositionMs(0);
    }
    setIsPlaying(!isPlaying);
  }

  function playFrom(startMs: number, key: string): void {
    setCurrentKey(key);
    seek(getLeadPosition(startMs));
    setIsPlaying(true);
    videosRef.current?.scrollIntoView({ block: 'nearest' });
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
        segments={isFollowing ? recorded.segments[channel] : segments[channel]}
        clock={clock}
        isArriving={
          canWatchLive && !isFollowing && endMs - positionMs < ARRIVING_MS
        }
      />
    );
  }

  const hasPhone = segments.phone.length > 0 || hasFrames.phone;
  // 영상을 보면서 바로 판단할 수 있게 넓으면 장면을 영상 옆에 두고, 영상의 높이 안에서 스크롤한다.
  return (
    <div className="@container mt-4">
      <div className="grid items-start gap-x-6 @min-[820px]:grid-cols-[minmax(0,1fr)_330px]">
        <div>
          <div ref={videosRef} className="scroll-mt-4">
            {renderVideo('screen')}
          </div>
          <SceneTimeline
            playback={recorded}
            control={{
              positionMs,
              endMs,
              isLive: isFollowing,
              onSeek: seek,
              onStep: step,
              onSceneClick: playFrom,
            }}
          />
          <div className="mt-1 mb-4 flex min-h-control flex-wrap items-center gap-x-1 gap-y-2">
            <IconButton
              label={isPlaying ? '멈추기' : '재생'}
              onClick={togglePlaying}
            >
              <Icon
                icon={isPlaying ? IconPlayerPauseFilled : IconPlayerPlayFilled}
                size={20}
              />
            </IconButton>
            <IconButton label="10초 전으로" onClick={() => step(-1)}>
              <Icon icon={IconRewindBackward10} size={20} />
            </IconButton>
            {canWatchLive && !isFollowing && (
              <IconButton label="실시간으로 보기" onClick={follow}>
                <Icon icon={IconPlayerTrackNextFilled} size={20} />
              </IconButton>
            )}
            {isFollowing ? (
              <p role="status" className="text-cell ms-2 text-ink">
                {describeLive(computer.status)}
              </p>
            ) : (
              <>
                <span className="text-cell mx-2 text-ink tabular-nums">
                  {formatPosition(positionMs)} / {formatPosition(endMs)}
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
              </>
            )}
          </div>
          <div className="grid grid-cols-2 items-start gap-3">
            {renderVideo('camera')}
            {hasPhone && renderVideo('phone')}
          </div>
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
