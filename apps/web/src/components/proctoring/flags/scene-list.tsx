import type { FlagVerdict, ProctoringFlag } from '@project-c/contracts';
import {
  IconAlertTriangle,
  IconAppWindow,
  IconCheck,
  IconDevicesPlus,
  IconPlayerPlayFilled,
  IconUserOff,
  IconUsers,
  IconVideoOff,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { formatPosition, type Playback, type PlaybackScene } from '../playback';
import { RequestError, setFlagVerdict } from '../proctoring-api';
import { describeScene, SCENE_NAMES } from './scene-text';

const SCENE_ICONS: Readonly<Record<ProctoringFlag['type'], TablerIcon>> = {
  'window-left': IconAppWindow,
  'monitor-added': IconDevicesPlus,
  'no-face': IconUserOff,
  'multiple-faces': IconUsers,
  'recording-gap': IconVideoOff,
};

interface SceneListProps {
  readonly sessionId: string;
  readonly playback: Playback;
  readonly canJudge: boolean;
  readonly onPlay: (startMs: number) => void;
}

export function SceneList({
  sessionId,
  playback: { scenes, uncheckedFaces },
  canJudge,
  onPlay,
}: SceneListProps) {
  // 저장하는 사이에 기록을 다시 읽어도 방금 고른 것이 되돌아가지 않게 따로 둔다.
  const [chosen, setChosen] = useState<ReadonlyMap<string, FlagVerdict>>(
    new Map(),
  );
  const getVerdict = ({ key, verdict }: PlaybackScene) =>
    chosen.get(key) ?? verdict;
  const judgedCount = scenes.filter((scene) => getVerdict(scene)).length;

  return (
    <>
      <h3 className="title-sub mt-7">의심 장면</h3>
      <p className="text-chat mt-1">
        {scenes.length === 0
          ? '기준에 걸린 장면이 없습니다.'
          : `자동으로 찾은 장면 ${scenes.length}개입니다. 부정행위라는 뜻은 아닙니다. 누르면 5초 전부터 재생합니다.`}
        {canJudge && scenes.length > 0 && ` ${judgedCount}개를 판단했습니다.`}
      </p>
      {scenes.length > 0 && (
        <ul className="mt-2 divide-y divide-line-row border-y border-line">
          {scenes.map((scene) => (
            <li
              key={scene.key}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1.5"
            >
              <SceneButton
                icon={SCENE_ICONS[scene.type]}
                name={SCENE_NAMES[scene.type]}
                description={describeScene(scene)}
                scene={scene}
                onPlay={onPlay}
              />
              {canJudge && (
                <VerdictButtons
                  sessionId={sessionId}
                  scene={scene}
                  verdict={getVerdict(scene)}
                  onChosen={(verdict) =>
                    setChosen((previous) =>
                      new Map(previous).set(scene.key, verdict),
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {uncheckedFaces.length > 0 && (
        <>
          <h3 className="title-sub mt-7">얼굴을 확인하지 못한 구간</h3>
          <p className="text-chat mt-1">
            영상은 있지만 얼굴 수를 모릅니다. 얼굴이 없었다는 뜻이 아니므로
            영상을 직접 봐 주세요.
          </p>
          <ul className="mt-2 divide-y divide-line-row border-y border-line">
            {uncheckedFaces.map((range) => (
              <li key={range.startMs} className="py-1.5">
                <SceneButton
                  icon={IconAlertTriangle}
                  name="확인하지 못함"
                  description={
                    range.isPending
                      ? '아직 확인하지 않았습니다.'
                      : '영상을 읽지 못해 자동으로 확인할 수 없습니다.'
                  }
                  scene={range}
                  onPlay={onPlay}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

interface SceneButtonProps {
  readonly icon: TablerIcon;
  readonly name: string;
  readonly description: string;
  readonly scene: Pick<PlaybackScene, 'startMs' | 'endMs'>;
  readonly onPlay: (startMs: number) => void;
}

function SceneButton({
  icon,
  name,
  description,
  scene: { startMs, endMs },
  onPlay,
}: SceneButtonProps) {
  return (
    <button
      type="button"
      className="text-chat flex min-w-0 flex-1 basis-[320px] items-start gap-3 rounded-control px-2 py-1.5 text-start hover:bg-row-hover"
      onClick={() => onPlay(startMs)}
    >
      <Icon
        icon={IconPlayerPlayFilled}
        size={14}
        className="mt-[5px] shrink-0 text-blue"
      />
      <span className="min-w-[92px] shrink-0 font-medium text-ink tabular-nums">
        {formatPosition(startMs)}~{formatPosition(endMs)}
      </span>
      <span className="min-w-0">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <Icon icon={icon} size={16} />
          {name}
        </span>{' '}
        <span className="block">{description}</span>
      </span>
    </button>
  );
}

const VERDICTS: readonly {
  readonly value: FlagVerdict;
  readonly label: string;
}[] = [
  { value: 'ok', label: '문제 없음' },
  { value: 'suspicious', label: '의심됨' },
];

interface VerdictButtonsProps {
  readonly sessionId: string;
  readonly scene: PlaybackScene;
  readonly verdict: FlagVerdict | null;
  readonly onChosen: (verdict: FlagVerdict) => void;
}

function VerdictButtons({
  sessionId,
  scene: { key, type, startMs },
  verdict,
  onChosen,
}: VerdictButtonsProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function choose(next: FlagVerdict): Promise<void> {
    setIsSaving(true);
    setMessage(null);
    try {
      await setFlagVerdict(sessionId, key, next);
      onChosen(next);
    } catch (error) {
      reportError(error);
      setMessage(
        error instanceof RequestError && error.status === 404
          ? '늦게 온 영상으로 장면이 바뀌었습니다. 새로고침해 주세요.'
          : '저장하지 못했습니다. 다시 눌러 주세요.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div>
      <div
        role="group"
        aria-label={`${formatPosition(startMs)} ${SCENE_NAMES[type]} 판단`}
        className="flex gap-1.5"
      >
        {VERDICTS.map(({ value, label }) => (
          <Button
            key={value}
            size="small"
            variant={verdict === value ? 'primary' : 'secondary'}
            aria-pressed={verdict === value}
            aria-disabled={isSaving}
            onClick={() => {
              if (!isSaving) {
                choose(value).catch(reportError);
              }
            }}
          >
            {verdict === value && <Icon icon={IconCheck} size={14} />}
            {label}
          </Button>
        ))}
      </div>
      <p role="alert" className="text-caption mt-1 text-red empty:hidden">
        {message}
      </p>
    </div>
  );
}
