import {
  LIVE_ALIVE_MS,
  type LiveDevice,
  liveMessageSchema,
} from '@project-c/contracts';
import { findLiveRoute, openLiveWatch, RequestError } from '../proctoring-api';
import { measureClock } from '../server-clock';
import { receiveEvents, waitUnlessStopped } from '../server-events';
import {
  describeConnection,
  LIVE_TRACKS,
  type LiveTrackName,
} from './live-connection';

const MIN_RETRY_MS = 2000;
const MAX_RETRY_MS = 30_000;
/** 응시자의 기기가 답한 뒤 이만큼 안에 연결되지 않으면 실패한 것으로 본다. */
const CONNECTING_MS = 15_000;

/**
 * - connecting: 응시자의 기기가 답하기를 기다리거나 연결하고 있다
 * - connected: 영상을 받고 있다
 * - busy: 다른 화면에서 보고 있다
 * - failed: 연결하지 못했다. 잠시 뒤 저절로 다시 연결한다
 */
export type LiveStatus = 'connecting' | 'connected' | 'busy' | 'failed';

export interface LiveState {
  readonly status: LiveStatus;
  /** 연결되었을 때만 들어 있다. */
  readonly tracks: Readonly<Partial<Record<LiveTrackName, MediaStreamTrack>>>;
  /** 서버 시각에서 이 컴퓨터의 시각을 뺀 값. 아직 재지 못했으면 null이다. */
  readonly clockOffsetMs: number | null;
}

export const LIVE_CONNECTING: LiveState = {
  status: 'connecting',
  tracks: {},
  clockOffsetMs: null,
};

/** 응시자의 기기 하나를 실시간으로 받는다. 그만 볼 때 부를 함수를 돌려주고, 부르면 응시자의 기기도 멈춘다. */
export function watchLive(
  sessionId: string,
  device: LiveDevice,
  onChange: (state: LiveState) => void,
): () => void {
  const stopping = new AbortController();
  const { signal } = stopping;

  async function run(): Promise<void> {
    let retryMs = MIN_RETRY_MS;
    let clockOffsetMs: number | null = null;
    while (!signal.aborted) {
      let status: LiveStatus = 'failed';
      try {
        await receive(sessionId, device, signal, (state) => {
          clockOffsetMs = state.clockOffsetMs;
          if (state.status === 'connected') {
            retryMs = MIN_RETRY_MS;
          }
          onChange(state);
        });
      } catch (error) {
        if (error instanceof RequestError) {
          if (error.status === 401 || error.status === 404) {
            onChange({ status: 'failed', tracks: {}, clockOffsetMs });
            return;
          }
          status = error.status === 409 ? 'busy' : 'failed';
        }
      }
      if (signal.aborted) {
        return;
      }
      onChange({ status, tracks: {}, clockOffsetMs });
      await waitUnlessStopped(retryMs, signal);
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    }
  }

  run().catch(reportError);
  return () => stopping.abort();
}

/** 연결이 끊길 때까지 받는다. */
async function receive(
  sessionId: string,
  device: LiveDevice,
  signal: AbortSignal,
  onChange: (state: LiveState) => void,
): Promise<void> {
  const { session: route, clockOffsetMs } = await measureClock(() =>
    findLiveRoute(sessionId),
  );
  onChange({ status: 'connecting', tracks: {}, clockOffsetMs });
  const connection = new RTCPeerConnection({
    iceServers: route.iceServers,
    iceTransportPolicy: route.iceTransportPolicy,
  });
  const broken = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const names = LIVE_TRACKS[device];
    const receivers = names.map(
      (name) =>
        connection.addTransceiver(name === 'microphone' ? 'audio' : 'video', {
          direction: 'recvonly',
        }).receiver,
    );
    connection.addEventListener('connectionstatechange', () => {
      if (connection.connectionState === 'connected') {
        clearTimeout(timer);
        onChange({
          status: 'connected',
          clockOffsetMs,
          tracks: Object.fromEntries(
            names.map((name, index) => [name, receivers[index].track]),
          ),
        });
      } else if (connection.connectionState === 'failed') {
        broken.abort();
      }
    });
    await connection.setLocalDescription();
    const offer = await describeConnection(connection);
    await receiveEvents({
      open: (openSignal) =>
        openLiveWatch(sessionId, { device, offer }, openSignal),
      schema: liveMessageSchema,
      maxSilenceMs: LIVE_ALIVE_MS * 3,
      signal: AbortSignal.any([signal, broken.signal]),
      onMessage: (message) => {
        if (message.type === 'answer') {
          timer = setTimeout(() => broken.abort(), CONNECTING_MS);
          connection
            .setRemoteDescription({ type: 'answer', sdp: message.answer })
            .catch((error: unknown) => {
              reportError(error);
              broken.abort();
            });
        }
      },
    });
  } finally {
    clearTimeout(timer);
    connection.close();
  }
}
