import {
  type ComputerChannel,
  type CreateProctoringSession,
  type PhoneStatus,
  proctoringModeSchema,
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
import {
  createSession,
  deleteSession,
  disconnectPhone,
  findPhoneStatus,
  findSession,
  RequestError,
  startSession,
} from './proctoring-api';
import { createStoredSegment } from './recorded-segment';
import { SegmentUploader, type UploadStatus } from './segment-uploader';
import { createSerialQueue } from './serial-queue';
import { measureClock } from './server-clock';

// 화면을 옮겨도 카메라와 화면 공유가 이어지도록 React 밖에 둔다. 새로고침하면 연결은 끊기고
// 진행 중인 감독의 정보만 남아, 다시 연결하면 같은 감독으로 이어진다.

const CHANNELS: readonly ComputerChannel[] = ['screen', 'camera'];
const VIDEO_BITS_PER_SECOND: Readonly<Record<ComputerChannel, number>> = {
  screen: 800_000,
  camera: 300_000,
};

/** 휴대폰의 상태를 다시 묻는 간격. 시험 중에 촬영이 잘 되고 있으면 뜸하게 묻는다. */
const PHONE_CHECK_MS = 2000;
const STEADY_PHONE_CHECK_MS = 5000;

const PREPARED_KEY = 'project-c:proctoring:prepared';
const ACTIVE_KEY = 'project-c:proctoring';
const LAST_PRACTICE_KEY = 'project-c:proctoring:last-practice';

const preparedSessionSchema = z.object({
  id: z.uuid(),
  mode: proctoringModeSchema,
  problemId: z.string(),
  inviteToken: z.string().nullable(),
});
export type PreparedSession = z.infer<typeof preparedSessionSchema>;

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
  /** 준비 화면에서 만들고 아직 시작하지 않은 감독 */
  readonly prepared: PreparedSession | null;
  /** 녹화하는 중인 감독 */
  readonly active: ActiveSession | null;
  /** 준비하거나 녹화하는 중인 감독의 휴대폰. 아직 모르면 null이다. */
  readonly phone: PhoneStatus | null;
  readonly streams: Readonly<Record<ComputerChannel, MediaStream | null>>;
  readonly upload: UploadStatus;
  /** 방금 마친 연습의 감독 */
  readonly lastPracticeId: string | null;
}

const INITIAL_STATE: ProctoringState = {
  isLoaded: false,
  prepared: null,
  active: null,
  phone: null,
  streams: { screen: null, camera: null },
  upload: { pendingCount: 0, isComplete: true, isRetrying: false },
  lastPracticeId: null,
};

let state = INITIAL_STATE;
const listeners = new Set<() => void>();
const recorders = new Map<ComputerChannel, ChannelRecorder>();
let finishing: Promise<void> | null = null;
const uploader = new SegmentUploader(
  (upload) => updateState({ upload }),
  ({ segment }) => segment.channel !== 'phone',
);
/** 감독을 만들고 지우는 요청이 뒤섞이면 둘을 만들 수 있어 차례로 보낸다. */
const runInOrder = createSerialQueue();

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
    active: readStored(ACTIVE_KEY, activeSessionSchema),
    lastPracticeId: sessionStorage.getItem(LAST_PRACTICE_KEY),
  });
  uploader.resume().catch(reportError);
}

function readStored<T>(key: string, schema: z.ZodType<T>): T | null {
  const text = sessionStorage.getItem(key);
  if (text === null) {
    return null;
  }
  const result = schema.safeParse(JSON.parse(text));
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

function releaseStreams(): void {
  for (const channel of CHANNELS) {
    const stream = state.streams[channel];
    if (stream) {
      disconnect(channel, stream);
    }
  }
}

/** 준비만 하고 나갔을 때 카메라와 화면 공유를 끈다. 돌아오면 같은 감독으로 이어서 준비한다. */
export function leavePreparation(): void {
  releaseStreams();
  if (state.prepared) {
    updateState({ prepared: null });
  }
}

/** 새로고침하기 전에 이 문제의 감독을 준비하고 있었는지 */
export function hasPreparation(input: CreateProctoringSession): boolean {
  const stored = readStored(PREPARED_KEY, preparedSessionSchema);
  return stored !== null && isPreparedFor(stored, input);
}

export function isPreparedFor(
  prepared: PreparedSession,
  { mode, problemId, inviteToken }: CreateProctoringSession,
): boolean {
  return (
    prepared.mode === mode &&
    prepared.problemId === problemId &&
    prepared.inviteToken === inviteToken
  );
}

/** 휴대폰을 연결할 수 있도록 시작하기 전에 감독을 만든다. 준비하던 감독이 있으면 이어 쓴다. */
export function prepareProctoring(
  input: CreateProctoringSession,
): Promise<void> {
  return runInOrder(async () => {
    if (state.prepared && isPreparedFor(state.prepared, input)) {
      return;
    }
    const stored = readStored(PREPARED_KEY, preparedSessionSchema);
    if (stored && isPreparedFor(stored, input)) {
      if (await canContinue(stored.id)) {
        updateState({ prepared: stored });
        return;
      }
    } else if (stored?.mode === 'practice') {
      // 다른 문제를 준비하다 그만둔 감독이다. 지우지 못해도 보관 기간이 지나면 지워진다.
      deleteSession(stored.id).catch(reportError);
    }
    const { id } = await createSession(input);
    const prepared: PreparedSession = { id, ...input };
    sessionStorage.setItem(PREPARED_KEY, JSON.stringify(prepared));
    updateState({ prepared });
  });
}

/** 시작 요청의 응답을 받지 못했으면 이미 시작했을 수 있다. 그때도 이어 쓴다. */
async function canContinue(sessionId: string): Promise<boolean> {
  try {
    return (await findSession(sessionId)).endedAt === null;
  } catch (error) {
    if (isMissing(error)) {
      return false;
    }
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof RequestError && error.status === 404;
}

/** 연습에서 감독을 껐을 때 준비하던 감독을 지운다. 연결한 휴대폰도 끊긴다. */
export function discardPreparation(): Promise<void> {
  releaseStreams();
  return runInOrder(async () => {
    const stored = readStored(PREPARED_KEY, preparedSessionSchema);
    forgetPreparation();
    if (stored) {
      await deleteSession(stored.id);
    }
  });
}

function forgetPreparation(): void {
  sessionStorage.removeItem(PREPARED_KEY);
  updateState({ prepared: null });
}

/** 연습에서 휴대폰 없이 시작한다. 아직 쓰지 않은 QR 코드도 쓸 수 없게 된다. */
export async function skipPhone(sessionId: string): Promise<void> {
  await disconnectPhone(sessionId);
  updateState({ phone: 'unpaired' });
}

/** 휴대폰의 상태를 되풀이해서 묻는다. 그만둘 때 부를 함수를 돌려준다. */
export function watchPhone(sessionId: string): () => void {
  let isWatching = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function check(): Promise<void> {
    try {
      const phone = await findPhoneStatus(sessionId);
      if (isWatching && phone !== state.phone) {
        updateState({ phone });
      }
    } catch {
      // 이 컴퓨터의 네트워크가 끊기면 휴대폰의 상태를 알 수 없다. 마지막 상태를 두고 다시 묻는다.
    }
    if (isWatching) {
      const isSteady = state.active !== null && state.phone === 'active';
      timer = setTimeout(
        () => {
          check().catch(reportError);
        },
        isSteady ? STEADY_PHONE_CHECK_MS : PHONE_CHECK_MS,
      );
    }
  }

  check().catch(reportError);
  return () => {
    isWatching = false;
    clearTimeout(timer);
    updateState({ phone: null });
  };
}

export async function startProctoring(
  input: CreateProctoringSession,
): Promise<void> {
  const { prepared } = state;
  if (!prepared || !isPreparedFor(prepared, input)) {
    throw new Error('감독을 준비하지 않고 시작했습니다.');
  }
  const { id, mode, problemId } = prepared;
  const { clockOffsetMs } = await startOrForget(id);
  const active: ActiveSession = { id, mode, problemId, clockOffsetMs };
  sessionStorage.setItem(ACTIVE_KEY, JSON.stringify(active));
  sessionStorage.removeItem(PREPARED_KEY);
  updateState({ active, prepared: null });
  recordConnectedChannels();
}

/** 감독이 지워졌으면 잊는다. 준비 화면이 새 감독을 만든다. */
async function startOrForget(
  sessionId: string,
): ReturnType<typeof measureClock> {
  try {
    return await measureClock(() => startSession(sessionId));
  } catch (error) {
    if (isMissing(error)) {
      forgetPreparation();
    }
    throw error;
  }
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
    onRecorded: (recorded) =>
      uploader.addSegment(createStoredSegment(active.id, channel, recorded)),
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
