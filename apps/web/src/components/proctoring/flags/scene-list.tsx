import type { FlagVerdict } from '@project-c/contracts';
import {
  IconAlertTriangle,
  IconCheck,
  IconPlayerPlayFilled,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Button, TextButton } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { MoreDetails } from '../../ui/more-details';
import { formatPosition, type Playback, type PlaybackScene } from '../playback';
import { RequestError, setFlagVerdict } from '../proctoring-api';
import { findNextUnjudged } from './next-scene';
import { SCENE_ICONS } from './scene-icons';
import {
  describeScene,
  describeUncheckedFaces,
  getSceneName,
} from './scene-text';

interface SceneListProps {
  readonly sessionId: string;
  readonly playback: Playback;
  /** 지금 보고 있는 장면 */
  readonly currentKey?: string;
  /** 영상을 폐기했으면 없다. 영상을 볼 수 없으므로 판단도 바꿀 수 없다. */
  readonly onPlay?: (startMs: number, key: string) => void;
}

export function SceneList({
  sessionId,
  playback: { scenes, uncheckedFaces, comparedFaceCount },
  currentKey,
  onPlay,
}: SceneListProps) {
  // 저장하는 사이에 기록을 다시 읽어도 방금 고른 것이 되돌아가지 않게 따로 둔다.
  const [chosen, setChosen] = useState<ReadonlyMap<string, FlagVerdict>>(
    new Map(),
  );
  const getVerdict = ({ key, verdict }: PlaybackScene) =>
    chosen.get(key) ?? verdict;
  const judgedCount = scenes.filter((scene) => getVerdict(scene)).length;

  const currentRef = useRef<HTMLLIElement>(null);
  const shownKeyRef = useRef(currentKey);
  useEffect(() => {
    // 화면을 열었을 때는 저절로 스크롤하지 않는다.
    if (shownKeyRef.current !== currentKey) {
      shownKeyRef.current = currentKey;
      currentRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [currentKey]);

  /** 처음 판단한 것이면 판단하지 않은 다음 장면을 이어서 보여 준다. 고른 것을 바꿀 때는 그대로 둔다. */
  function choose(scene: PlaybackScene, verdict: FlagVerdict): void {
    const isFirst = getVerdict(scene) === null;
    setChosen((previous) => new Map(previous).set(scene.key, verdict));
    const next = findNextUnjudged(
      scenes,
      scene.key,
      (other) => getVerdict(other) !== null,
    );
    if (isFirst && next) {
      onPlay?.(next.startMs, next.key);
    }
  }

  return (
    <>
      <h3 className={joinClassNames('title-sub', !onPlay && 'mt-7')}>
        의심 장면
      </h3>
      <p className="text-chat mt-1">
        {scenes.length === 0
          ? '기준에 걸린 장면이 없습니다.'
          : `${scenes.length}개 중 ${judgedCount}개를 판단했습니다.`}
        {scenes.length > 0 && ' 부정행위라는 뜻은 아닙니다.'}
        {!onPlay &&
          scenes.length > 0 &&
          ' 영상을 볼 수 없어 판단을 더 바꿀 수 없습니다.'}
      </p>
      {comparedFaceCount === 0 && (
        <p className="text-chat mt-1">
          {onPlay
            ? '얼굴 사진과 비교하지 못해 ‘다른 얼굴’은 찾지 않았습니다.'
            : '얼굴을 비교한 결과는 영상과 함께 지워 ‘다른 얼굴’은 나오지 않습니다.'}
        </p>
      )}
      {(onPlay || comparedFaceCount > 0) && (
        <MoreDetails summary="어떻게 찾았나요?" className="mt-1">
          {onPlay && '장면을 누르면 5초 전부터 재생하고 판단할 수 있습니다. '}
          {comparedFaceCount > 0 &&
            `웹캠의 얼굴을 시작 전 얼굴 사진과 ${comparedFaceCount}번 비교했습니다. `}
          얼굴은 지원자의 컴퓨터가 확인해 보낸 값이라 틀리거나 바뀌었을 수
          있습니다.
        </MoreDetails>
      )}
      {scenes.length > 0 && (
        <ul className="mt-2 divide-y divide-line-row border-y border-line">
          {scenes.map((scene) => (
            <li
              key={scene.key}
              ref={scene.key === currentKey ? currentRef : undefined}
              aria-current={scene.key === currentKey ? 'true' : undefined}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 aria-[current]:bg-row-hover"
            >
              <SceneRow
                icon={SCENE_ICONS[scene.type]}
                name={getSceneName(scene)}
                description={describeScene(scene)}
                scene={scene}
                onPlay={onPlay && (() => onPlay(scene.startMs, scene.key))}
              />
              {onPlay && scene.repeats && scene.key === currentKey && (
                <div
                  role="group"
                  aria-label="하나씩 보기"
                  className="flex w-full flex-wrap gap-x-3 gap-y-1 ps-[34px] pb-1"
                >
                  {scene.repeats.map(({ startMs }) => (
                    <TextButton
                      key={startMs}
                      className="tabular-nums"
                      onClick={() => onPlay(startMs, scene.key)}
                    >
                      {formatPosition(startMs)}
                    </TextButton>
                  ))}
                </div>
              )}
              {/* 영상을 보고 판단하도록 지금 보는 장면에만 버튼을 둔다. */}
              {!(onPlay && scene.key === currentKey) && (
                <VerdictLabel verdict={getVerdict(scene)} />
              )}
              {onPlay && scene.key === currentKey && (
                <VerdictButtons
                  sessionId={sessionId}
                  scene={scene}
                  verdict={getVerdict(scene)}
                  onChosen={(verdict) => choose(scene, verdict)}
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
            영상을 녹화했지만 얼굴 수를 모릅니다. 얼굴이 없었다는 뜻은 아닙니다.
          </p>
          <ul className="mt-2 divide-y divide-line-row border-y border-line">
            {uncheckedFaces.map((range) => (
              <li key={range.startMs} className="py-1.5">
                <SceneRow
                  icon={IconAlertTriangle}
                  name="확인하지 못함"
                  description={describeUncheckedFaces(onPlay !== undefined)}
                  scene={range}
                  onPlay={
                    onPlay &&
                    (() => onPlay(range.startMs, `unchecked:${range.startMs}`))
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

interface SceneRowProps {
  readonly icon: TablerIcon;
  readonly name: string;
  readonly description: string;
  readonly scene: Pick<PlaybackScene, 'startMs' | 'endMs'>;
  readonly onPlay?: () => void;
}

/** 재생할 영상이 있을 때만 누를 수 있다. */
function SceneRow({
  icon,
  name,
  description,
  scene: { startMs, endMs },
  onPlay,
}: SceneRowProps) {
  const content = (
    <>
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
    </>
  );
  if (!onPlay) {
    return (
      <div className="text-chat flex min-w-0 flex-1 basis-[280px] items-start gap-3 px-2 py-1.5">
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="text-chat flex min-w-0 flex-1 basis-[280px] items-start gap-3 rounded-control px-2 py-1.5 text-start hover:bg-row-hover"
      onClick={onPlay}
    >
      <Icon
        icon={IconPlayerPlayFilled}
        size={14}
        className="mt-[5px] shrink-0 text-blue"
      />
      {content}
    </button>
  );
}

function describeFailure(error: unknown): string {
  const status = error instanceof RequestError ? error.status : null;
  if (status === 404) {
    return '늦게 온 영상으로 장면이 바뀌었습니다. 새로고침해 주세요.';
  }
  return status === 410
    ? '영상을 폐기해 판단을 바꿀 수 없습니다. 새로고침해 주세요.'
    : '저장하지 못했습니다. 다시 눌러 주세요.';
}

const VERDICTS: readonly {
  readonly value: FlagVerdict;
  readonly label: string;
}[] = [
  { value: 'ok', label: '문제 없음' },
  { value: 'suspicious', label: '의심됨' },
];

interface VerdictLabelProps {
  readonly verdict: FlagVerdict | null;
}

/** 고른 판단만 보여 준다. */
function VerdictLabel({ verdict }: VerdictLabelProps) {
  const label = VERDICTS.find(({ value }) => value === verdict)?.label;
  return (
    <p className="text-chat px-2 max-md:ps-28">
      판단 <span className="font-medium text-ink">{label ?? '하지 않음'}</span>
    </p>
  );
}

interface VerdictButtonsProps {
  readonly sessionId: string;
  readonly scene: PlaybackScene;
  readonly verdict: FlagVerdict | null;
  readonly onChosen: (verdict: FlagVerdict) => void;
}

function VerdictButtons({
  sessionId,
  scene,
  verdict,
  onChosen,
}: VerdictButtonsProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function choose(next: FlagVerdict): Promise<void> {
    setIsSaving(true);
    setMessage(null);
    try {
      await setFlagVerdict(sessionId, scene.key, next);
      onChosen(next);
    } catch (error) {
      reportError(error);
      setMessage(describeFailure(error));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="ps-[34px]">
      <div
        role="group"
        aria-label={`${formatPosition(scene.startMs)} ${getSceneName(scene)} 판단`}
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
