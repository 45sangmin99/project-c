import type { ProctoringFlag, RecordingChannel } from '@project-c/contracts';
import type { ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { Playback, PlaybackRange } from '../playback';
import { SCENE_NAMES } from './scene-text';

const COMPUTER_CHANNELS: readonly RecordingChannel[] = ['screen', 'camera'];
const VIDEO_LABELS: Readonly<Record<RecordingChannel, string>> = {
  screen: '화면 영상',
  camera: '웹캠 영상',
  phone: '휴대폰 영상',
};
const SCENE_TYPES: readonly ProctoringFlag['type'][] = [
  'window-left',
  'monitor-added',
  'no-face',
  'multiple-faces',
  'head-turned',
];

interface SceneTimelineProps {
  readonly playback: Playback;
  /** 재생 위치를 옮기는 막대. 영상을 폐기했으면 없다. */
  readonly children?: ReactNode;
}

/**
 * 재생 막대 아래에 영상을 녹화한 구간과 의심 장면을 줄마다 나눠 그린다.
 * 줄의 이름으로 구별하므로 색을 몰라도 읽을 수 있고, 같은 내용이 아래 목록에 글로 있다.
 */
export function SceneTimeline({
  playback: { durationMs, segments, gaps, scenes, uncheckedFaces },
  children,
}: SceneTimelineProps) {
  // 연결했지만 영상을 하나도 보내지 못한 휴대폰도 끊긴 구간으로 그린다.
  const hasPhone =
    segments.phone.length > 0 ||
    gaps.some(({ channel }) => channel === 'phone');
  const channels = hasPhone
    ? [...COMPUTER_CHANNELS, 'phone' as const]
    : COMPUTER_CHANNELS;
  const sceneRows = SCENE_TYPES.map((type) => ({
    type,
    ranges: scenes.filter((scene) => scene.type === type),
  })).filter(({ ranges }) => ranges.length > 0);
  return (
    <div className="text-caption mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1">
      {children && (
        <>
          <span aria-hidden="true">재생 위치</span>
          {children}
        </>
      )}
      {channels.map((channel) => (
        <Row
          key={channel}
          label={VIDEO_LABELS[channel]}
          ranges={gaps.filter((gap) => gap.channel === channel)}
          durationMs={durationMs}
          trackClassName="bg-blue-border"
          markClassName="bg-red"
        />
      ))}
      {sceneRows.map(({ type, ranges }) => (
        <Row
          key={type}
          label={SCENE_NAMES[type]}
          ranges={ranges}
          durationMs={durationMs}
          trackClassName="bg-track"
          markClassName="bg-retry-ink"
        />
      ))}
      {uncheckedFaces.length > 0 && (
        <Row
          label="얼굴 확인 못 함"
          ranges={uncheckedFaces}
          durationMs={durationMs}
          trackClassName="bg-track"
          markClassName="border border-dashed border-muted bg-surface"
        />
      )}
    </div>
  );
}

interface RowProps {
  readonly label: string;
  readonly ranges: readonly PlaybackRange[];
  readonly durationMs: number;
  readonly trackClassName: string;
  readonly markClassName: string;
}

/** 재생 막대의 손잡이가 움직이는 폭에 맞춰 양쪽을 조금 띄운다. */
function Row({
  label,
  ranges,
  durationMs,
  trackClassName,
  markClassName,
}: RowProps) {
  return (
    <>
      <span aria-hidden="true">{label}</span>
      <div
        aria-hidden="true"
        className={joinClassNames(
          'relative mx-2 h-2 overflow-hidden rounded-small',
          trackClassName,
        )}
      >
        {ranges.map(({ startMs, endMs }) => (
          <span
            key={startMs}
            className={joinClassNames(
              'absolute inset-y-0 min-w-1',
              markClassName,
            )}
            style={{
              // 끝에서 시작한 짧은 장면도 막대 밖으로 나가지 않게 한다.
              left: `min(${(startMs / durationMs) * 100}%, 100% - 4px)`,
              width: `${((endMs - startMs) / durationMs) * 100}%`,
            }}
          />
        ))}
      </div>
    </>
  );
}
