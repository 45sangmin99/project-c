import type { Stills, UnjudgedScenes } from '@project-c/contracts';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from '../../ui/icon';
import { SCENE_ICONS } from '../flags/scene-icons';
import { createPhotoUrl } from '../identity/photo-api';
import { createStillUrl, findStills } from '../proctoring-api';
import { chooseStills, getStillTime, type Still } from './choose-stills';
import { VideoStill } from './video-still';

/** 방금 생긴 장면의 영상은 아직 올라오지 않았을 수 있다. */
const RETRY_MS = 10_000;
const MAX_TRIES = 4;
/** 스크롤하면 바로 보이도록 화면에 들어오기 조금 전부터 받는다. */
const VIEW_MARGIN = '200px';

interface SceneStillsProps {
  readonly inviteToken: string;
  readonly scenes: UnjudgedScenes;
}

/** 의심 장면의 종류에 맞는 영상을 정지 화면으로 보여 준다. */
export function SceneStills({
  inviteToken,
  scenes: { type, longest },
}: SceneStillsProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const hasAppeared = useHasAppeared(boxRef);
  const at = getStillTime(longest);
  const { stills, isSearching } = useStills(inviteToken, at, hasAppeared);
  const chosen = stills ? chooseStills(type, stills) : [];
  return (
    <div
      ref={boxRef}
      className="grid aspect-video auto-cols-fr grid-flow-col gap-px overflow-hidden bg-ink"
    >
      {stills && chosen.length > 0 ? (
        chosen.map((still) => (
          <figure
            key={still.id}
            className="relative m-0 grid min-w-0 place-items-center"
          >
            <StillImage sessionId={stills.sessionId} still={still} />
            <figcaption className="text-caption absolute bottom-1.5 left-1.5 rounded-small bg-ink px-1.5 text-on-fill">
              {still.label}
            </figcaption>
          </figure>
        ))
      ) : (
        <p className="text-caption grid place-content-center justify-items-center gap-1.5 text-on-fill">
          <Icon icon={SCENE_ICONS[type]} size={26} />
          {isSearching ? '불러오는 중' : '보여 줄 영상이 없습니다'}
        </p>
      )}
    </div>
  );
}

interface StillImageProps {
  readonly sessionId: string;
  readonly still: Still;
}

function StillImage({ sessionId, still }: StillImageProps) {
  return still.kind === 'photo' ? (
    <img
      src={createPhotoUrl(sessionId, still.id)}
      alt="시작 전 얼굴 사진"
      className="absolute inset-0 size-full object-contain"
    />
  ) : (
    <VideoStill
      src={createStillUrl(sessionId, still.id)}
      offsetMs={still.offsetMs}
      label={`${still.label} 영상의 한 장면`}
    />
  );
}

/** 한 번 보였으면 다시 화면 밖으로 나가도 true다. */
function useHasAppeared(ref: RefObject<HTMLElement | null>): boolean {
  const [hasAppeared, setHasAppeared] = useState(false);
  useEffect(() => {
    if (hasAppeared || !ref.current) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setHasAppeared(true);
        }
      },
      { rootMargin: VIEW_MARGIN },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [hasAppeared, ref]);
  return hasAppeared;
}

interface StillsState {
  readonly stills: Stills | null;
  readonly isSearching: boolean;
}

function useStills(
  inviteToken: string,
  at: string,
  isEnabled: boolean,
): StillsState {
  const [state, setState] = useState<StillsState>({
    stills: null,
    isSearching: true,
  });
  useEffect(() => {
    if (!isEnabled) {
      return;
    }
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function search(triesLeft: number): void {
      findStills(inviteToken, at)
        .catch((error: unknown) => {
          reportError(error);
          return null;
        })
        .then((stills) => {
          if (!isCurrent) {
            return;
          }
          const isFound = stills !== null && stills.segments.length > 0;
          setState({ stills, isSearching: !isFound && triesLeft > 0 });
          if (!isFound && triesLeft > 0) {
            timer = setTimeout(() => search(triesLeft - 1), RETRY_MS);
          }
        })
        .catch(reportError);
    }
    setState({ stills: null, isSearching: true });
    search(MAX_TRIES - 1);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [inviteToken, at, isEnabled]);
  return state;
}
