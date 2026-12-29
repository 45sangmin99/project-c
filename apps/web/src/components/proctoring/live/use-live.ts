import type { LiveDevice } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { LIVE_CONNECTING, type LiveState, watchLive } from './watch-live';

/** 켜 둔 동안에만 응시자의 기기에 실시간 영상을 요청한다. */
export function useLive(
  sessionId: string,
  device: LiveDevice,
  isEnabled: boolean,
): LiveState {
  const [state, setState] = useState(LIVE_CONNECTING);
  useEffect(() => {
    if (!isEnabled) {
      return;
    }
    setState(LIVE_CONNECTING);
    const stop = watchLive(sessionId, device, setState);
    return () => {
      stop();
      setState(LIVE_CONNECTING);
    };
  }, [sessionId, device, isEnabled]);
  return state;
}

/** 응시자가 화면 공유를 끊거나 카메라가 멈추면 영상이 오지 않는다. */
export function useHasFrames(track: MediaStreamTrack | undefined): boolean {
  const [hasFrames, setHasFrames] = useState(false);
  useEffect(() => {
    if (!track) {
      return;
    }
    const update = () => setHasFrames(!track.muted);
    update();
    track.addEventListener('mute', update);
    track.addEventListener('unmute', update);
    return () => {
      track.removeEventListener('mute', update);
      track.removeEventListener('unmute', update);
      setHasFrames(false);
    };
  }, [track]);
  return hasFrames;
}
