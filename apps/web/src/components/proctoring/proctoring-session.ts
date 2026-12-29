import {
  COMPUTER_BEAT_MS,
  type ComputerChannel,
  type ComputerHeartbeat,
  type CreateProctoringSession,
  type PhoneStatus,
  proctoringModeSchema,
} from '@project-c/contracts';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { ChannelRecorder } from './channel-recorder';
import { findCoverReason } from './cover-reason';
import { EventTracker } from './flags/event-tracker';
import { type FaceFlagType, FaceWatcher } from './flags/face-watcher';
import {
  createEventNotice,
  createFaceNotice,
  NOTICE_MS,
  type Notice,
} from './flags/notice';
import { findOwnFacePhoto } from './identity/photo-api';
import { LiveSender } from './live/live-sender';
import {
  connectCamera,
  connectScreen,
  type ConnectionResult,
  stopStream,
} from './media-connection';
import {
  answerLive,
  cancelPreparation,
  createSession,
  deleteSession,
  findPhoneStatus,
  findSession,
  RequestError,
  sendComputerHeartbeat,
  startSession,
} from './proctoring-api';
import { createStoredSegment } from './recorded-segment';
import { SegmentUploader, type UploadStatus } from './segment-uploader';
import { createSerialQueue } from './serial-queue';
import { measureClock } from './server-clock';
import { readStored, removeStored, writeStored } from './stored-json';
import { FaceCounter, type FaceSample } from './vision/face-counter';

// 화면을 옮겨도 카메라와 화면 공유가 이어지도록 React 밖에 둔다. 새로고침하면 연결은 끊기고
// 진행 중인 감독의 정보만 남아, 다시 연결하면 같은 감독으로 이어진다.
// 연습은 이 탭에서 지켜보고 알리기만 한다. 영상, 사건, 사진을 보내거나 저장하지 않는다. 휴대폰을 연결할 때만 서버에
// 감독을 만들어 연결과 마친 단계를 주고받고, 끝나면 바로 지운다.

const CHANNELS: readonly ComputerChannel[] = ['screen', 'camera'];
const VIDEO_BITS_PER_SECOND: Readonly<Record<ComputerChannel, number>> = {
  screen: 800_000,
  camera: 300_000,
};

/** 휴대폰의 상태를 다시 묻는 간격. 시험 중에 촬영이 잘 되고 있으면 뜸하게 묻는다. */
const PHONE_CHECK_MS = 2000;
const STEADY_PHONE_CHECK_MS = 5000;

/** 시작 전 얼굴 사진을 받지 못했을 때 다시 받기까지 기다리는 시간 */
const PHOTO_RETRY_MS = 10_000;

const PREPARED_KEY = 'project-c:proctoring:prepared';
const ACTIVE_KEY = 'project-c:proctoring';

const preparedSessionSchema = z.object({
  id: z.uuid(),
  mode: proctoringModeSchema,
  problemId: z.string(),
  inviteToken: z.string().nullable(),
});
export type PreparedSession = z.infer<typeof preparedSessionSchema>;

const activeSessionSchema = z.object({
  /** 휴대폰 없이 연습하면 이 탭에서만 쓰는 값이다. */
  id: z.uuid(),
  mode: proctoringModeSchema,
  problemId: z.string(),
  /** 휴대폰을 연결하느라 서버에 감독을 만들었는지. 기업 시험은 항상 만든다. */
  hasPhone: z.boolean().default(true),
  /** 시연하느라 모니터가 두 대 이상이어도 막거나 기록하지 않는지. 시작할 때 정한다. */
  allowsExtraMonitor: z.boolean().default(false),
  /** 서버 시각에서 이 컴퓨터의 시각을 뺀 값 */
  clockOffsetMs: z.number(),
  /** 끝냈지만 아직 디스크에 다 적지 못했을 때만 있다. 새로고침하면 이 시각으로 마저 끝낸다. */
  endedAt: z.iso.datetime().optional(),
});
export type ActiveSession = z.infer<typeof activeSessionSchema>;
type StartOptions = Pick<ActiveSession, 'allowsExtraMonitor'>;

interface ProctoringState {
  /** 새로고침 전에 진행하던 감독을 읽었는지 */
  readonly isLoaded: boolean;
  /** 준비 화면에서 만들고 아직 시작하지 않은 감독 */
  readonly prepared: PreparedSession | null;
  /** 녹화하는 중인 시험이나 지켜보는 중인 연습 */
  readonly active: ActiveSession | null;
  /** 준비하거나 녹화하는 중인 감독의 휴대폰. 아직 모르면 null이다. */
  readonly phone: PhoneStatus | null;
  readonly streams: Readonly<Record<ComputerChannel, MediaStream | null>>;
  /** 녹화하는 동안 모니터가 두 대 이상 연결되어 있는지. 여러 대를 허용했으면 항상 false다. */
  readonly hasExtraMonitor: boolean;
  readonly isFullscreen: boolean;
  /** 웹캠에서 얼굴이 사라졌는지. 얼굴을 확인하지 못하고 있으면 false다. */
  readonly isFaceAway: boolean;
  readonly upload: UploadStatus;
  /** 화면 구석에 잠깐 보여 주는 알림 */
  readonly notices: readonly Notice[];
}

const INITIAL_STATE: ProctoringState = {
  isLoaded: false,
  prepared: null,
  active: null,
  phone: null,
  streams: { screen: null, camera: null },
  hasExtraMonitor: false,
  isFullscreen: false,
  isFaceAway: false,
  upload: { pendingCount: 0, isComplete: true, isRetrying: false },
  notices: [],
};

let state = INITIAL_STATE;
const listeners = new Set<() => void>();
/** 어느 감독의 영상을 찍는지 함께 적어, 다른 감독의 녹화기를 이어 쓰지 않는다. */
const recorders = new Map<
  ComputerChannel,
  { readonly sessionId: string; readonly recorder: ChannelRecorder }
>();
/** 준비 화면을 나가면 바뀐다. 권한을 묻는 사이에 나갔는지 확인한다. */
let connectionScope = {};
let finishing: Promise<void> | null = null;
const uploader = new SegmentUploader(
  (upload) => updateState({ upload }),
  ({ segment }) => segment.channel !== 'phone',
  true,
);
/** 담당자가 보고 있는 동안에만 보낸다. */
const liveSender = new LiveSender(
  'computer',
  async (liveId, answer) => {
    if (state.active) {
      await answerLive(state.active.id, 'computer', liveId, answer);
    }
  },
  () => recorders.forEach(({ recorder }) => recorder.cut()),
);
/** 녹화하는 동안에만 있다. */
let eventTracker: EventTracker | null = null;
/** 웹캠이 연결된 동안에만 있다. 시작하자마자 셀 수 있도록 준비할 때부터 켜 둔다. */
let faceCounter: FaceCounter | null = null;
let faceWatcher = new FaceWatcher();
/** 기업 시험에서 알리지 않는 것. 얼굴이 없으면 화면을 가려 이미 알렸고, 고개를 돌린 것은 담당자에게만 표시한다. */
const UNTOLD_IN_EXAM: ReadonlySet<FaceFlagType> = new Set([
  'no-face',
  'head-turned',
]);
/** 연습에서 찍은 얼굴 사진. 이 탭의 메모리에만 두고, 끝나면 버린다. */
let practiceFace: Blob | null = null;
/** 마지막으로 알린 상태. 시험을 시작할 때마다 비운다. */
let lastBeat: { readonly sentAt: number } & ComputerHeartbeat = {
  sentAt: 0,
  isRecording: false,
  isFaceAway: false,
};
/** 시험 중에 전체 화면을 풀고 아직 돌아오지 않았는지 */
let hasLeftFullscreen = false;
/** 연습에서 창을 벗어나도 되는 동안인지. 가상 환경에 로그인하려면 다른 탭을 열어야 한다. */
let isLeavingAllowed = false;
const noticeTimers = new Map<string, ReturnType<typeof setTimeout>>();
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
  const stored = readStored('sessionStorage', ACTIVE_KEY, activeSessionSchema);
  updateState({
    isLoaded: true,
    active: stored?.endedAt === undefined ? stored : null,
  });
  if (stored) {
    eventTracker = createEventTracker(stored);
    if (stored.endedAt !== undefined) {
      finishEvents(stored.endedAt);
      completeEnding(stored, stored.endedAt).catch(reportError);
    }
  }
  uploader.resume().catch(reportError);
}

/** 실패하면 응시자에게 보여 줄 문구를 돌려준다. */
export async function connectChannel(
  channel: ComputerChannel,
): Promise<string | null> {
  const scope = connectionScope;
  const result: ConnectionResult = await (channel === 'screen'
    ? connectScreen()
    : connectCamera());
  if (!result.success) {
    return result.message;
  }
  const { stream } = result;
  if (scope !== connectionScope) {
    stopStream(stream);
    return null;
  }
  const previous = state.streams[channel];
  if (previous) {
    disconnect(channel, previous);
  }
  for (const track of stream.getTracks()) {
    // 응시자가 공유를 멈추거나 장치가 빠졌을 때다. 우리가 멈추면 이 이벤트가 오지 않는다.
    track.addEventListener('ended', () => disconnect(channel, stream));
  }
  if (channel === 'camera') {
    faceWatcher = new FaceWatcher();
    faceCounter = new FaceCounter(stream.getVideoTracks()[0], watchFaces);
  }
  updateState({ streams: { ...state.streams, [channel]: stream } });
  shareTracks();
  recordConnectedChannels();
  return null;
}

function disconnect(channel: ComputerChannel, stream: MediaStream): void {
  if (state.streams[channel] !== stream) {
    return;
  }
  stopRecorder(channel).catch(reportError);
  if (channel === 'camera') {
    faceCounter?.close();
    faceCounter = null;
  }
  stopStream(stream);
  updateState({ streams: { ...state.streams, [channel]: null } });
  shareTracks();
}

/** 다시 연결한 화면이나 웹캠을 담당자가 이어서 보게 한다. */
function shareTracks(): void {
  const { screen, camera } = state.streams;
  liveSender.setTracks({
    screen: screen?.getVideoTracks()[0],
    camera: camera?.getVideoTracks()[0],
    microphone: camera?.getAudioTracks()[0],
  });
}

function releaseStreams(): void {
  connectionScope = {};
  for (const channel of CHANNELS) {
    const stream = state.streams[channel];
    if (stream) {
      disconnect(channel, stream);
    }
  }
}

/**
 * 준비만 하고 나가거나 연습에서 감독을 껐을 때 카메라와 화면 공유를 끈다. 준비하던 시험이 있으면 그 감독도 지운다.
 * 감독을 지우면 연결한 휴대폰의 카메라도 꺼진다.
 */
export function leavePreparation(): void {
  releaseStreams();
  practiceFace = null;
  if (state.prepared) {
    updateState({ prepared: null });
  }
  if (readStored('sessionStorage', PREPARED_KEY, preparedSessionSchema)) {
    runInOrder(discardPreparation).catch(reportError);
  }
}

async function discardPreparation(): Promise<void> {
  const stored = readStored(
    'sessionStorage',
    PREPARED_KEY,
    preparedSessionSchema,
  );
  if (!stored) {
    return;
  }
  try {
    await cancelPreparation(stored.id);
  } catch (error) {
    // 응답을 받지 못했을 뿐 이미 시작한 감독이면 남겨 두고, 돌아왔을 때 이어 간다.
    // 네트워크 문제면 다음에 다시 지운다. 끝내 지우지 못해도 서버가 하루 뒤에 지운다.
    if (!isMissing(error)) {
      throw error;
    }
  }
  forgetPreparation();
}

/** 새로고침하기 전에 이 문제의 감독을 준비하고 있었는지 */
export function hasPreparation(input: CreateProctoringSession): boolean {
  const stored = readStored(
    'sessionStorage',
    PREPARED_KEY,
    preparedSessionSchema,
  );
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
    const stored = readStored(
      'sessionStorage',
      PREPARED_KEY,
      preparedSessionSchema,
    );
    if (stored && isPreparedFor(stored, input)) {
      if (await canContinue(stored.id)) {
        updateState({ prepared: stored });
        return;
      }
    } else if (stored) {
      // 다른 문제를 준비하다 그만둔 감독이다.
      cancelPreparation(stored.id).catch(reportError);
    }
    const { id } = await createSession(input);
    const prepared: PreparedSession = { id, ...input };
    writeStored('sessionStorage', PREPARED_KEY, prepared);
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

/** 연습에서 휴대폰 없이 하기로 했다. 연결한 화면과 웹캠은 그대로 쓴다. */
export function cancelPhone(): void {
  updateState({ prepared: null });
  runInOrder(discardPreparation).catch(reportError);
}

/** 연습에서 찍은 얼굴 사진을 시험처럼 웹캠의 얼굴과 비교하는 데만 쓴다. */
export function keepPracticeFace(photo: Blob | null): void {
  practiceFace = photo;
}

function forgetPreparation(): void {
  removeStored('sessionStorage', PREPARED_KEY);
  updateState({ prepared: null });
}

/** 휴대폰의 상태를 되풀이해서 묻는다. 시험 중에는 컴퓨터의 상태를 알릴 때 함께 받으므로 묻지 않는다. 그만둘 때 부를 함수를 돌려준다. */
export function watchPhone(sessionId: string): () => void {
  let isWatching = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function check(): Promise<void> {
    const { active } = state;
    const isInExam = active?.mode === 'exam' && active.id === sessionId;
    try {
      const phone = isInExam ? state.phone : await findPhoneStatus(sessionId);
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

/** 준비한 기업 시험이나, 휴대폰까지 연결한 연습을 시작한다. */
export async function startProctoring(
  input: CreateProctoringSession,
  { allowsExtraMonitor }: StartOptions,
): Promise<void> {
  const { prepared } = state;
  if (!prepared || !isPreparedFor(prepared, input)) {
    throw new Error('감독을 준비하지 않고 시작했습니다.');
  }
  const { id, mode, problemId } = prepared;
  const { clockOffsetMs } = await startOrForget(id);
  // 시작하지 못하면 앞의 시험을 그대로 이어 간다. 끝내는 것은 되돌릴 수 없다.
  await finishPrevious();
  activate({
    id,
    mode,
    problemId,
    hasPhone: true,
    allowsExtraMonitor,
    clockOffsetMs,
  });
  forgetPreparation();
}

/** 휴대폰 없이 연습을 시작한다. 서버에 아무것도 보내지 않는다. */
export async function startPractice(
  problemId: string,
  { allowsExtraMonitor }: StartOptions,
): Promise<void> {
  await finishPrevious();
  activate({
    id: crypto.randomUUID(),
    mode: 'practice',
    problemId,
    hasPhone: false,
    allowsExtraMonitor,
    clockOffsetMs: 0,
  });
}

function activate(active: ActiveSession): void {
  writeStored('sessionStorage', ACTIVE_KEY, active);
  eventTracker = createEventTracker(active);
  lastBeat = { ...lastBeat, sentAt: 0 };
  updateState({ active });
  recordConnectedChannels();
}

/**
 * 다른 문제의 시험을 끝내지 않고 준비했으면 새 녹화기를 만들기 전에 그 감독을 끝낸다. 남겨 두면 녹화기가 새 시험의 영상을
 * 앞의 기록으로 보낸다. 준비하며 연결한 화면과 웹캠은 새 시험에서 이어 쓴다.
 */
async function finishPrevious(): Promise<void> {
  await finishing;
  const { active } = state;
  if (active) {
    await end(active);
    updateState({ active: null });
  }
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

/** 이 문제의 연습 감독만 끝낸다. 다른 문제나 기업 시험의 감독은 그대로 둔다. */
export async function finishPractice(problemId: string): Promise<void> {
  const { active } = state;
  if (active?.mode === 'practice' && active.problemId === problemId) {
    await finishProctoring();
  }
}

async function finish(): Promise<void> {
  const { active } = state;
  if (!active) {
    return;
  }
  await end(active);
  updateState({ active: null });
  releaseStreams();
}

async function end(active: ActiveSession): Promise<void> {
  liveSender.close();
  const endedAt = new Date(getServerNow(active)).toISOString();
  if (active.mode === 'practice') {
    finishEvents(endedAt);
    removeStored('sessionStorage', ACTIVE_KEY);
    practiceFace = null;
    if (active.hasPhone) {
      // 지우면 휴대폰의 카메라도 꺼진다. 지우지 못해도 서버가 하루 안에 지운다.
      deleteSession(active.id).catch(reportError);
    }
    return;
  }
  // 디스크에 다 적기 전에 새로고침해도 끝난 시각을 잃지 않게 먼저 남긴다.
  writeStored('sessionStorage', ACTIVE_KEY, { ...active, endedAt });
  finishEvents(endedAt);
  // 마지막 조각을 넘겨받을 때까지 진행 중으로 두어, 그 전에 창을 닫으려 하면 막는다.
  await Promise.all(CHANNELS.map(stopRecorder));
  await completeEnding(active, endedAt);
}

/** 마지막 조각과 끝난 시각을 디스크에 적은 다음에 진행 중인 감독을 잊는다. */
async function completeEnding(
  { id }: ActiveSession,
  endedAt: string,
): Promise<void> {
  await uploader.waitForSaves();
  if (await uploader.addEnding({ sessionId: id, endedAt })) {
    removeStored('sessionStorage', ACTIVE_KEY);
  }
}

/** 연습에서만 따른다. 풀이를 시작하기 전처럼 창을 벗어나야 하는 동안 켜 둔다. */
export function allowLeaving(isAllowed: boolean): void {
  isLeavingAllowed = isAllowed;
}

/**
 * 창의 초점, 모니터, 전체 화면이 바뀌었을 수 있을 때마다 부른다.
 * 다시 연결하거나 모니터 설정을 바꾸려면 창을 벗어나야 하므로, 그 까닭으로 화면을 가린 동안은 이탈로 보지 않는다.
 */
export function trackEvents({
  isFocused,
  hasExtraMonitor: isExtended,
  isFullscreen,
}: {
  readonly isFocused: boolean;
  readonly hasExtraMonitor: boolean;
  readonly isFullscreen: boolean;
}): void {
  const wasFullscreen = state.isFullscreen;
  const hasExtraMonitor =
    isExtended && state.active?.allowsExtraMonitor !== true;
  if (
    state.hasExtraMonitor !== hasExtraMonitor ||
    wasFullscreen !== isFullscreen
  ) {
    updateState({ hasExtraMonitor, isFullscreen });
  }
  // 얼굴을 더 세지 못하게 되면 새 장면이 오지 않으므로 여기서도 확인한다.
  updateFaceAway();
  beatIfNeeded();
  const reason = findCoverReason(state);
  // 화면을 다시 공유하면 브라우저가 전체 화면을 푼다. 응시자가 푼 것만 이탈로 본다.
  hasLeftFullscreen =
    reason === 'not-fullscreen' && (wasFullscreen || hasLeftFullscreen);
  const canLeave =
    reason === 'disconnected' ||
    reason === 'extra-monitor' ||
    (isLeavingAllowed && state.active?.mode === 'practice');
  eventTracker?.update({
    'window-left': !canLeave && (!isFocused || hasLeftFullscreen),
    'monitor-added': hasExtraMonitor,
  });
}

function updateFaceAway(): void {
  const isFaceAway = faceWatcher.isAway(Date.now());
  if (state.isFaceAway !== isFaceAway) {
    updateState({ isFaceAway });
  }
}

/** 담당자의 현황판에 지금 상태를 알린다. 바뀌었으면 바로, 그대로면 정해진 간격마다 보낸다. */
function beatIfNeeded(): void {
  const { active, streams, isFaceAway } = state;
  if (active?.mode !== 'exam') {
    return;
  }
  const isRecording = streams.screen !== null && streams.camera !== null;
  const now = Date.now();
  if (
    now - lastBeat.sentAt < COMPUTER_BEAT_MS &&
    lastBeat.isRecording === isRecording &&
    lastBeat.isFaceAway === isFaceAway
  ) {
    return;
  }
  lastBeat = { sentAt: now, isRecording, isFaceAway };
  sendComputerHeartbeat(active.id, { isRecording, isFaceAway })
    .then(({ status: phone, live }) => {
      if (state.active?.id !== active.id) {
        return;
      }
      if (state.phone !== phone) {
        updateState({ phone });
      }
      liveSender.update(live);
    })
    // 네트워크가 끊겼으면 다음 간격에 그때의 상태를 보낸다. 10초가 지나면 서버가 끊긴 것으로 본다.
    .catch(() => undefined);
}

function createEventTracker(active: ActiveSession): EventTracker {
  return new EventTracker({
    sessionId: active.id,
    getNow: () => getServerNow(active),
    onChange: (event) => {
      if (active.mode === 'exam') {
        uploader.addEvent({ id: event.id, sessionId: active.id, event });
      }
      const notice = createEventNotice(event);
      if (notice) {
        showNotice(notice);
      }
    },
  });
}

function watchFaces(sample: FaceSample): void {
  // 준비하는 동안에는 자리를 비워도 된다.
  const type = state.active && faceWatcher.track(sample);
  updateFaceAway();
  // 응시자가 다른 창을 오래 보면 화면의 타이머가 늦어지지만, 얼굴은 Worker가 세므로 제때 온다.
  beatIfNeeded();
  if (sample.count > 0) {
    hideNotice('no-face');
  }
  if (type && !(state.active?.mode === 'exam' && UNTOLD_IN_EXAM.has(type))) {
    showNotice(createFaceNotice(type));
  }
}

function finishEvents(endedAt: string): void {
  eventTracker?.finish(endedAt);
  eventTracker = null;
}

/** 같은 알림이 떠 있으면 새로 바꾸고 시간을 다시 잰다. */
function showNotice(notice: Notice): void {
  clearTimeout(noticeTimers.get(notice.id));
  noticeTimers.set(
    notice.id,
    setTimeout(() => hideNotice(notice.id), NOTICE_MS),
  );
  updateState({
    notices: [...state.notices.filter(({ id }) => id !== notice.id), notice],
  });
}

function hideNotice(noticeId: Notice['id']): void {
  if (noticeTimers.has(noticeId)) {
    clearTimeout(noticeTimers.get(noticeId));
    noticeTimers.delete(noticeId);
    updateState({ notices: state.notices.filter(({ id }) => id !== noticeId) });
  }
}

function recordConnectedChannels(): void {
  const { active, streams } = state;
  if (active?.mode === 'practice' && practiceFace) {
    faceCounter?.compareWith(practiceFace);
  }
  if (active?.mode !== 'exam') {
    return;
  }
  for (const channel of CHANNELS) {
    const stream = streams[channel];
    if (stream && recorders.get(channel)?.sessionId !== active.id) {
      // 앞의 시험을 끝내는 사이에 다시 연결했으면 그 시험의 녹화기가 남아 있을 수 있다.
      stopRecorder(channel).catch(reportError);
      recorders.set(channel, {
        sessionId: active.id,
        recorder: createRecorder(active, channel, stream),
      });
    }
  }
}

function createRecorder(
  active: ActiveSession,
  channel: ComputerChannel,
  stream: MediaStream,
): ChannelRecorder {
  // 마지막 조각은 카메라를 끈 다음에 온다. 그때도 이 카메라에서 센 수를 읽는다.
  const counter = channel === 'camera' ? faceCounter : null;
  if (counter) {
    startComparing(active.id, counter);
  }
  return new ChannelRecorder({
    stream,
    videoBitsPerSecond: VIDEO_BITS_PER_SECOND[channel],
    getNow: () => getServerNow(active),
    onRecorded: (recorded) => {
      const startedAt = recorded.startedAt.getTime() - active.clockOffsetMs;
      const { durationMs } = recorded;
      const faces = counter && {
        faceCounts: counter.getCounts(startedAt, durationMs),
        faceSimilarity: counter.getSimilarity(startedAt, durationMs),
        headYaws: counter.getYaws(startedAt, durationMs),
      };
      uploader.addSegment(
        createStoredSegment(active.id, channel, recorded, faces ?? undefined),
      );
    },
    // 연결이 끊긴 것과 같게 다뤄 응시자가 다시 연결하게 한다.
    onFailed: () => disconnect(channel, stream),
  });
}

/** 시작 전 얼굴 사진을 받아 웹캠의 얼굴과 비교하기 시작한다. 받지 못하면 카메라가 켜져 있는 동안 다시 해 본다. */
function startComparing(sessionId: string, counter: FaceCounter): void {
  if (counter !== faceCounter || state.active?.id !== sessionId) {
    return;
  }
  findOwnFacePhoto(sessionId)
    .then((photo) => {
      if (photo) {
        counter.compareWith(photo);
      }
    })
    .catch((error: unknown) => {
      reportError(error);
      setTimeout(() => startComparing(sessionId, counter), PHOTO_RETRY_MS);
    });
}

async function stopRecorder(channel: ComputerChannel): Promise<void> {
  const current = recorders.get(channel);
  recorders.delete(channel);
  await current?.recorder.stop();
}

function getServerNow({ clockOffsetMs }: ActiveSession): number {
  return Date.now() + clockOffsetMs;
}
