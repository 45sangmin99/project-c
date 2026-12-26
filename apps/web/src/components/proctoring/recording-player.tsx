'use client';

import type { ProctoringRecord, RecordingChannel } from '@project-c/contracts';
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Tabs } from '../ui/tabs';
import { ChannelVideo, type PlaybackClock } from './channel-video';
import { createPlayback, formatPosition, type Playback } from './playback';

const TICK_MS = 100;
/** 장면이 시작되기 조금 전부터 보여 준다. */
const LEAD_MS = 5000;
const RATES = ['1', '2', '4'] as const;
type Rate = (typeof RATES)[number];

const CHANNEL_NAMES: Readonly<Record<RecordingChannel, string>> = {
  screen: '화면',
  camera: '웹캠과 마이크',
  phone: '휴대폰',
};
const COMPUTER_CHANNELS = ['screen', 'camera'] as const;

interface RecordingPlayerProps {
  readonly record: ProctoringRecord;
}

export function RecordingPlayer({ record }: RecordingPlayerProps) {
  const playback = createPlayback(record);
  const { durationMs, segments, gaps } = playback;
  const [positionMs, setPositionMs] = useState(0);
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

  function playFrom(startMs: number): void {
    setPositionMs(Math.max(0, startMs - LEAD_MS));
    setIsPlaying(true);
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

  return (
    <>
      <div className="mt-4 grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start gap-4 max-md:grid-cols-1">
        {renderVideo('screen')}
        <div className="grid gap-3">
          {renderVideo('camera')}
          {segments.phone.length > 0 && renderVideo('phone')}
        </div>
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
      <input
        type="range"
        min={0}
        max={durationMs}
        step={1000}
        value={positionMs}
        aria-label="재생 위치"
        aria-valuetext={formatPosition(positionMs)}
        className="mt-3 w-full"
        onChange={(event) => setPositionMs(event.target.valueAsNumber)}
      />
      <Coverage playback={playback} />
      <h3 className="title-sub mt-7">녹화가 끊긴 구간</h3>
      {gaps.length === 0 ? (
        <p className="text-chat mt-1.5">
          처음부터 끝까지 빠진 영상이 없습니다.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line-row border-y border-line">
          {gaps.map((gap) => (
            <li
              key={`${gap.channel}-${gap.startMs}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5"
            >
              <span>
                <span className="font-medium text-ink tabular-nums">
                  {formatPosition(gap.startMs)}~{formatPosition(gap.endMs)}
                </span>{' '}
                {CHANNEL_NAMES[gap.channel]} 영상이 없습니다
              </span>
              <Button size="small" onClick={() => playFrom(gap.startMs)}>
                이 구간 보기
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface CoverageProps {
  readonly playback: Playback;
}

/** 영상이 있는 구간과 끊긴 구간을 재생 위치 막대에 맞춰 그린다. 같은 내용이 아래 목록에 있다. */
function Coverage({ playback: { durationMs, segments, gaps } }: CoverageProps) {
  // 연결했지만 영상을 하나도 보내지 못한 휴대폰도 끊긴 구간으로 그린다.
  const hasPhone =
    segments.phone.length > 0 ||
    gaps.some(({ channel }) => channel === 'phone');
  const channels: readonly RecordingChannel[] = hasPhone
    ? [...COMPUTER_CHANNELS, 'phone']
    : COMPUTER_CHANNELS;
  return (
    <div aria-hidden="true" className="mt-2 grid gap-1.5">
      {channels.map((channel) => (
        <div
          key={channel}
          className="relative h-2 overflow-hidden rounded-small bg-blue-border"
        >
          {gaps
            .filter((gap) => gap.channel === channel)
            .map((gap) => (
              <span
                key={gap.startMs}
                className="absolute inset-y-0 bg-red"
                style={{
                  left: `${(gap.startMs / durationMs) * 100}%`,
                  width: `${((gap.endMs - gap.startMs) / durationMs) * 100}%`,
                }}
              />
            ))}
        </div>
      ))}
    </div>
  );
}
