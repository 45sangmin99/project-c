import type { RecordingChannel } from '@project-c/contracts';
import { useEffect, useEffectEvent, useState } from 'react';
import { type BufferedSegments, LiveBuffer, NO_BUFFER } from './live-buffer';
import type { LiveState } from './watch-live';

interface LiveBufferState {
  readonly segments: BufferedSegments;
  readonly cut: () => void;
}

/** 실시간으로 오는 영상을 담는다. 연결이 끊겨도 담아 둔 것은 화면을 닫을 때까지 볼 수 있다. */
export function useLiveBuffer(
  tracks: LiveState['tracks'],
  hasFrames: Readonly<Record<RecordingChannel, boolean>>,
  getPosition: () => number,
): LiveBufferState {
  const [buffer, setBuffer] = useState<LiveBuffer | null>(null);
  const [segments, setSegments] = useState(NO_BUFFER);
  const readPosition = useEffectEvent(getPosition);

  useEffect(() => {
    const created = new LiveBuffer({
      getPosition: () => readPosition(),
      onChange: setSegments,
    });
    setBuffer(created);
    return () => {
      created.close();
      setSegments(NO_BUFFER);
    };
  }, []);

  useRecording(buffer, 'screen', hasFrames.screen, tracks.screen);
  useRecording(
    buffer,
    'camera',
    hasFrames.camera,
    tracks.camera,
    tracks.microphone,
  );
  useRecording(buffer, 'phone', hasFrames.phone, tracks.phone);
  return { segments, cut: () => buffer?.cut() };
}

function useRecording(
  buffer: LiveBuffer | null,
  channel: RecordingChannel,
  hasFrames: boolean,
  video: MediaStreamTrack | undefined,
  audio?: MediaStreamTrack,
): void {
  useEffect(() => {
    if (!buffer || !hasFrames || !video) {
      return;
    }
    return buffer.record(
      channel,
      new MediaStream(audio ? [video, audio] : [video]),
    );
  }, [buffer, channel, hasFrames, video, audio]);
}
