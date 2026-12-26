import {
  type CreateProctoringSession,
  proctoringModeSchema,
  type RecordingChannel,
} from '@project-c/contracts';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { ChannelRecorder } from './channel-recorder';
import {
  connectCamera,
  connectScreen,
  type ConnectionResult,
  stopStream,
} from './media-connection';
import { createSession, deleteSession, startSession } from './proctoring-api';
import { SegmentUploader, type UploadStatus } from './segment-uploader';

// 화면을 옮겨도 카메라와 화면 공유가 이어지도록 React 밖에 둔다. 새로고침하면 연결은 끊기고
// 진행 중인 감독의 정보만 남아, 다시 연결하면 같은 감독으로 이어진다.

export type ComputerChannel = Exclude<RecordingChannel, 'phone'>;

const CHANNELS: readonly ComputerChannel[] = ['screen', 'camera'];
const VIDEO_BITS_PER_SECOND: Readonly<Record<ComputerChannel, number>> = {
  screen: 800_000,
  camera: 300_000,
};

const ACTIVE_KEY = 'project-c:proctoring';
const LAST_PRACTICE_KEY = 'project-c:proctoring:last-practice';

const activeSessionSchema = z.object({
  id: z.uuid(),
  mode: proctoringModeSchema,
  problemId: z.string(),
  /** 서버 시각에서 이 컴퓨터의 시각을 뺀 값 */
  clockOffsetMs: z.number(),
});
export type ActiveSession = z.infer<typeof activeSessionSchema>;

interface ProctoringState {
  /** 새로고침 전에 진행하던 감독을 읽었는지 */
  readonly isLoaded: boolean;
  /** 녹화하는 중인 감독 */
  readonly active: ActiveSession | null;
  readonly streams: Readonly<Record<ComputerChannel, MediaStream | null>>;
  readonly upload: UploadStatus;
  /** 방금 마친 연습의 감독 */
  readonly lastPracticeId: string | null;
}

const INITIAL_STATE: ProctoringState = {
  isLoaded: false,
  active: null,
  streams: { screen: null, camera: null },
  upload: { pendingCount: 0, isComplete: true, isRetrying: false },
  lastPracticeId: null,
};

let state = INITIAL_STATE;
const listeners = new Set<() => void>();
const recorders = new Map<ComputerChannel, ChannelRecorder>();
let finishing: Promise<void> | null = null;
const uploader = new SegmentUploader((upload) => updateState({ upload }));

function updateState(changes: Partial<ProctoringState>): void {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProctoring(): ProctoringState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL_STATE,
  );
}

/** 처음 열었을 때 한 번 부른다. 진행하던 감독과 보내지 못한 영상을 이어받는다. */
export function resumeProctoring(): void {
  if (state.isLoaded) {
    return;
  }
  updateState({
    isLoaded: true,
    active: readActiveSession(),
    lastPracticeId: sessionStorage.getItem(LAST_PRACTICE_KEY),
  });
  uploader.resume().catch(reportError);
}

function readActiveSession(): ActiveSession | null {
  const text = sessionStorage.getItem(ACTIVE_KEY);
  if (text === null) {
    return null;
  }
  const result = activeSessionSchema.safeParse(JSON.parse(text));
  return result.success ? result.data : null;
}

/** 실패하면 응시자에게 보여 줄 문구를 돌려준다. */
export async function connectChannel(
  channel: ComputerChannel,
): Promise<string | null> {
  const result: ConnectionResult = await (channel === 'screen'
    ? connectScreen()
    : connectCamera());
  if (!result.success) {
    return result.message;
  }
  const { stream } = result;
  const previous = state.streams[channel];
  if (previous) {
    disconnect(channel, previous);
  }
  for (const track of stream.getTracks()) {
    // 응시자가 공유를 멈추거나 장치가 빠졌을 때다. 우리가 멈추면 이 이벤트가 오지 않는다.
    track.addEventListener('ended', () => disconnect(channel, stream));
  }
  updateState({ streams: { ...state.streams, [channel]: stream } });
  recordConnectedChannels();
  return null;
}

function disconnect(channel: ComputerChannel, stream: MediaStream): void {
  if (state.streams[channel] !== stream) {
    return;
  }
  stopRecorder(channel).catch(reportError);
  stopStream(stream);
  updateState({ streams: { ...state.streams, [channel]: null } });
}

/** 준비만 하고 나갔을 때 카메라와 화면 공유를 끈다. */
export function releaseStreams(): void {
  for (const channel of CHANNELS) {
    const stream = state.streams[channel];
    if (stream) {
      disconnect(channel, stream);
    }
  }
}

export async function startProctoring(
  input: CreateProctoringSession,
): Promise<void> {
  const { id } = await createSession(input);
  const requestedAt = Date.now();
  const { serverTime } = await startSession(id);
  // 요청과 응답에 걸린 시간의 가운데에 서버가 시각을 적었다고 본다.
  const respondedAt = (requestedAt + Date.now()) / 2;
  const active: ActiveSession = {
    id,
    mode: input.mode,
    problemId: input.problemId,
    clockOffsetMs: Date.parse(serverTime) - respondedAt,
  };
  sessionStorage.setItem(ACTIVE_KEY, JSON.stringify(active));
  updateState({ active });
  recordConnectedChannels();
}

/** 여러 번 불러도 한 번만 끝낸다. */
export function finishProctoring(): Promise<void> {
  finishing ??= finish().finally(() => {
    finishing = null;
  });
  return finishing;
}

async function finish(): Promise<void> {
  const { active } = state;
  if (!active) {
    return;
  }
  const endedAt = new Date(getServerNow(active)).toISOString();
  // 마지막 조각을 넘겨받을 때까지 진행 중으로 두어, 그 전에 창을 닫으려 하면 막는다.
  await Promise.all(CHANNELS.map(stopRecorder));
  uploader.addEnding({ sessionId: active.id, endedAt });
  sessionStorage.removeItem(ACTIVE_KEY);
  if (active.mode === 'practice') {
    sessionStorage.setItem(LAST_PRACTICE_KEY, active.id);
    updateState({ lastPracticeId: active.id });
  }
  updateState({ active: null });
  releaseStreams();
}

export async function deleteLastPractice(id: string): Promise<void> {
  await deleteSession(id);
  sessionStorage.removeItem(LAST_PRACTICE_KEY);
  updateState({ lastPracticeId: null });
}

function recordConnectedChannels(): void {
  const { active, streams } = state;
  if (!active) {
    return;
  }
  for (const channel of CHANNELS) {
    const stream = streams[channel];
    if (stream && !recorders.has(channel)) {
      recorders.set(channel, createRecorder(active, channel, stream));
    }
  }
}

function createRecorder(
  active: ActiveSession,
  channel: ComputerChannel,
  stream: MediaStream,
): ChannelRecorder {
  return new ChannelRecorder({
    stream,
    videoBitsPerSecond: VIDEO_BITS_PER_SECOND[channel],
    getNow: () => getServerNow(active),
    onRecorded: ({ video, startedAt, durationMs }) => {
      const id = crypto.randomUUID();
      uploader.addSegment({
        id,
        sessionId: active.id,
        segment: {
          id,
          channel,
          startedAt: startedAt.toISOString(),
          durationMs,
          mimeType: video.type.startsWith('video/mp4')
            ? 'video/mp4'
            : 'video/webm',
          byteSize: video.size,
        },
        video,
      });
    },
  });
}

async function stopRecorder(channel: ComputerChannel): Promise<void> {
  const recorder = recorders.get(channel);
  recorders.delete(channel);
  await recorder?.stop();
}

function getServerNow({ clockOffsetMs }: ActiveSession): number {
  return Date.now() + clockOffsetMs;
}
