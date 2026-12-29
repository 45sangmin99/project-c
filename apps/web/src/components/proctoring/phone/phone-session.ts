import type {
  CheckedPhotoKind,
  PhoneSession,
  ProctoringPhotos,
  ProctoringSession,
} from '@project-c/contracts';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { ChannelRecorder } from '../channel-recorder';
import { LiveSender } from '../live/live-sender';
import {
  type CameraFacing,
  canRecordOnPhone,
  connectPhoneCamera,
  stopStream,
} from '../media-connection';
import {
  answerLive,
  connectPhone,
  RequestError,
  sendPhoneHeartbeat,
} from '../proctoring-api';
import { createStoredSegment } from '../recorded-segment';
import { SegmentUploader, type UploadStatus } from '../segment-uploader';
import {
  getAcceptedId,
  hasFinishedDesk,
  hasFinishedPlacement,
  hasFinishedSurroundings,
} from '../desk/preparation-progress';
import { findPhotos } from '../identity/photo-api';
import {
  chooseClock,
  type ClockMeasurement,
  measureClock,
} from '../server-clock';
import { readStored, removeStored, writeStored } from '../stored-json';
import {
  getCameraUse,
  getPhonePhase,
  hasSentAll,
  type PhonePhase,
} from './phone-phase';
import { keepScreenOn, letScreenTurnOff } from './screen-wake-lock';

// 휴대폰 화면의 상태. 감독이 시작하고 끝난 것은 소식을 보낼 때마다 받는 응답으로 안다.
// 휴대폰은 언제든 다른 앱으로 넘어가므로, 상태가 바뀔 때마다 syncRecorder로 녹화를 켜고 끈다.
// 연습에서는 카메라만 켜 두고 녹화하지 않는다. 사진은 서버가 올릴 주소를 주지 않아 이 휴대폰을 떠나지 않는다.

const VIDEO_BITS_PER_SECOND = 300_000;
/** 시작한 것은 빨리 알아야 앞부분이 비지 않는다. */
const WAITING_BEAT_MS = 1000;
/** 서버는 10초 동안 소식이 없으면 끊긴 것으로 본다. */
const STARTED_BEAT_MS = 4000;
/** 다른 앱에서 돌아온 직후에는 멈춘 카메라가 스스로 돌아오기도 한다. */
const CAMERA_RECOVERY_MS = 1000;

const LINK_KEY = 'project-c:proctoring:phone';
/** 신분증을 꺼냈고 아직 치웠다고 하지 않았다는 표시. 사진은 저장하지 않는다. */
const ID_CARD_OUT_KEY = 'project-c:proctoring:id-card-out';
/** 옆모습을 찍을 때 응시자가 고른 카메라. 시험 중에 새로고침해도 세워 둔 방향 그대로 찍는다. */
const SELF_FACING_KEY = 'project-c:proctoring:self-camera';

/** 새로고침하거나 브라우저를 다시 열어도 이어 갈 수 있게 남기는 정보. 권한은 쿠키에 있다. */
const phoneLinkSchema = z.object({
  sessionId: z.uuid(),
  connectedAt: z.number(),
});
type PhoneLink = z.infer<typeof phoneLinkSchema>;

export interface PhoneState {
  readonly link:
    | 'connecting'
    | 'connected'
    | 'unsupported'
    | 'no-code'
    | 'unreachable'
    | 'replaced'
    | 'revoked';
  /** 마지막으로 받은 감독 상태 */
  readonly session: ProctoringSession | null;
  readonly stream: MediaStream | null;
  /** 카메라에서 영상이 들어오고 있는지. 전화를 받거나 다른 앱으로 넘어가면 멈춘다. */
  readonly isCameraLive: boolean;
  readonly isCameraOpening: boolean;
  readonly cameraError: string | null;
  /** 카메라는 켜졌지만 브라우저가 영상을 만들지 못했는지 */
  readonly hasRecorderFailed: boolean;
  /** 켜져 있거나 켜려는 카메라 */
  readonly facing: CameraFacing;
  /** 이 감독에 신분증을 올렸는지. 연결한 다음 서버에 물어본다. */
  readonly idCard: 'unknown' | 'missing' | 'uploaded';
  /** 신분증을 고르고 찍는 화면을 열어 두었는지. 시험이 시작되면 저절로 닫힌다. */
  readonly isIdCardOpen: boolean;
  /**
   * 신분증을 카메라 앞에 꺼냈는지. 치웠다고 누를 때까지는 시험이 시작되어도 녹화하지 않는다.
   * 새로고침해도 잊지 않는다.
   */
  readonly isIdCardOut: boolean;
  /** 이 감독에 올린 사진과 책상을 치웠는지. 아직 모르면 null이다. */
  readonly photos: ProctoringPhotos | null;
  /** 책상을 치우고 찍는 화면을 열어 두었는지 */
  readonly isDeskOpen: boolean;
  /** 주변을 찍는 화면을 열어 두었는지 */
  readonly isSurroundingsOpen: boolean;
  /** 휴대폰의 자리를 맞추는 화면을 열어 두었는지 */
  readonly isPlacementOpen: boolean;
  /** 컴퓨터에서 배치 사진을 찍으라고 눌렀지만 아직 찍지 않은 요청 */
  readonly pendingShotId: string | null;
  /** 마지막 소식이 서버에 닿았는지 */
  readonly isOnline: boolean;
  readonly isScreenKeptOn: boolean;
  /** 촬영을 마치고 마지막 조각까지 넘겼는지 */
  readonly isFinished: boolean;
  /** 지난번에 보내지 못한 영상을 다 읽었는지 */
  readonly isResumed: boolean;
  /** 저장해 둔 영상을 읽지 못해 보내지 못했는지 */
  readonly hasUnreadVideo: boolean;
  readonly upload: UploadStatus;
}

const INITIAL_STATE: PhoneState = {
  link: 'connecting',
  session: null,
  stream: null,
  isCameraLive: false,
  isCameraOpening: false,
  cameraError: null,
  hasRecorderFailed: false,
  facing: 'environment',
  idCard: 'unknown',
  isIdCardOpen: false,
  isIdCardOut: false,
  photos: null,
  isDeskOpen: false,
  isSurroundingsOpen: false,
  isPlacementOpen: false,
  pendingShotId: null,
  isOnline: true,
  isScreenKeptOn: true,
  isFinished: false,
  isResumed: false,
  hasUnreadVideo: false,
  upload: { pendingCount: 0, isComplete: true, isRetrying: false },
};

let state = INITIAL_STATE;
const listeners = new Set<() => void>();
let isOpened = false;
let link: PhoneLink | null = null;
/** 연결하지 못해 아직 쓰지 않은 토큰 */
let unusedToken: string | null = null;
/** 어디까지 준비했는지 묻고 있는 연결 */
let checkingLink: PhoneLink | null = null;
/** 마지막으로 받은 촬영 요청. 소식을 보낼 때마다 같은 요청이 여러 번 온다. */
let lastShotId: string | null = null;
let clock: ClockMeasurement | null = null;
let recorder: ChannelRecorder | null = null;
/** 담당자가 보고 있는 동안에만 보낸다. */
const liveSender = new LiveSender(
  'phone',
  async (liveId, answer) => {
    if (link) {
      await answerLive(link.sessionId, 'phone', liveId, answer);
    }
  },
  () => recorder?.cut(),
);
/** 녹화를 끈 뒤에도 조각은 조금 늦게 나온다. */
let recorderStopped: Promise<void> = Promise.resolve();
let isFinishing = false;
let beatTimer: ReturnType<typeof setTimeout> | undefined;
let isBeating = false;
let shouldBeatAgain = false;

const uploader = new SegmentUploader(
  (upload) => {
    updateState({ upload });
    if (state.session?.endedAt && hasSentAll(state)) {
      beat();
    }
  },
  ({ segment }) => segment.channel === 'phone',
);

function updateState(changes: Partial<PhoneState>): void {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePhone(): PhoneState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL_STATE,
  );
}

/** 화면을 처음 열었을 때 한 번 부른다. */
export function openPhone(): void {
  if (isOpened) {
    return;
  }
  isOpened = true;
  if (!canRecordOnPhone()) {
    // 토큰을 쓰지 않고 주소에 남겨 둔다. 같은 주소를 다른 브라우저에서 열 수 있다.
    updateState({ link: 'unsupported' });
    return;
  }
  updateState({
    isIdCardOut:
      readStored('localStorage', ID_CARD_OUT_KEY, z.boolean()) === true,
  });
  uploader
    .resume()
    .catch((error: unknown) => {
      reportError(error);
      updateState({ hasUnreadVideo: true });
    })
    .finally(() => {
      updateState({ isResumed: true });
      beat();
    });
  document.addEventListener('visibilitychange', handleVisibility);
  // 이 화면을 열어 둔 채로 새 QR 코드를 찍으면 # 뒤만 바뀔 수 있다.
  addEventListener('hashchange', connectWithCode);
  // 같은 휴대폰의 다른 탭에서 새로 연결했으면 이 탭은 물러난다.
  addEventListener('storage', ({ key, newValue }) => {
    if (key === LINK_KEY && newValue !== null) {
      stopFilming('replaced');
    }
  });
  connectWithCode();
}

function connectWithCode(): void {
  const token = location.hash.slice(1);
  if (token !== '') {
    // 한 번 쓴 토큰이 방문 기록에 남지 않게 한다.
    history.replaceState(null, '', location.pathname);
    unusedToken = token;
    connect(token).catch(reportError);
  } else if (!link) {
    resumeLink();
  }
}

export async function retryConnection(): Promise<void> {
  if (unusedToken !== null) {
    await connect(unusedToken);
  }
}

async function connect(token: string): Promise<void> {
  leaveSession();
  updateState({ link: 'connecting' });
  try {
    const measured = await measureClock(() => connectPhone(token));
    const { session } = measured;
    // 시험 중에 연결하면 첫 소식을 보내기 전에 녹화를 시작할 수 있어 시차를 바로 맞춘다.
    clock = measured;
    unusedToken = null;
    link = { sessionId: session.id, connectedAt: Date.now() };
    writeStored('localStorage', LINK_KEY, link);
    removeStored('localStorage', SELF_FACING_KEY);
    updateState({
      link: 'connected',
      session,
      facing: session.startedAt === null ? 'environment' : readSelfFacing(),
    });
    beat();
  } catch (error) {
    if (!(error instanceof RequestError) || error.status >= 500) {
      updateState({ link: 'unreachable' });
      return;
    }
    unusedToken = null;
    // 같은 코드를 두 번 찍었으면 이 휴대폰은 이미 연결되어 있다.
    resumeLink();
  }
}

/** 지난번에 연결한 감독으로 이어 간다. */
function resumeLink(): void {
  link = readStored('localStorage', LINK_KEY, phoneLinkSchema);
  if (link) {
    updateState({ link: 'connected' });
    beat();
  } else {
    updateState({ link: 'no-code' });
  }
}

/** 더 찍을 수 없다. 마지막 조각까지 넘겨받고, 받아 주는 영상은 계속 보낸다. */
function stopFilming(reason: 'replaced' | 'revoked'): void {
  leaveSession();
  updateState({ link: reason });
  recorderStopped
    .then(() => {
      if (state.link === reason) {
        updateState({ isFinished: true });
      }
    })
    .catch(reportError);
}

function leaveSession(): void {
  link = null;
  clock = null;
  liveSender.close();
  isFinishing = false;
  clearTimeout(beatTimer);
  closeCamera();
  letScreenTurnOff().catch(reportError);
  updateState({
    session: null,
    isFinished: false,
    cameraError: null,
    hasRecorderFailed: false,
    idCard: 'unknown',
    isIdCardOpen: false,
    photos: null,
    isDeskOpen: false,
    isSurroundingsOpen: false,
    isPlacementOpen: false,
    pendingShotId: null,
  });
}

/** 지금 상태를 서버에 알리고 감독의 상태를 받는다. 그 뒤로 정해진 간격마다 되풀이한다. */
function beat(): void {
  clearTimeout(beatTimer);
  if (!link) {
    return;
  }
  if (isBeating) {
    shouldBeatAgain = true;
    return;
  }
  isBeating = true;
  sendBeat(link)
    .catch(reportError)
    .finally(() => {
      isBeating = false;
      if (shouldBeatAgain) {
        shouldBeatAgain = false;
        beat();
      } else if (link) {
        beatTimer = setTimeout(
          beat,
          state.session?.startedAt ? STARTED_BEAT_MS : WAITING_BEAT_MS,
        );
      }
    });
}

async function sendBeat(sender: PhoneLink): Promise<void> {
  const hasEnded = state.session !== null && state.session.endedAt !== null;
  const isDone = hasEnded && hasSentAll(state);
  // 신분증을 치우기 전에는 촬영하지 않는 것으로 알린다. 서버가 기업 시험을 시작하지 않는다.
  const isActive = hasEnded
    ? !isDone
    : state.isCameraLive && !state.hasRecorderFailed && !state.isIdCardOut;
  let measured: ClockMeasurement<PhoneSession>;
  try {
    measured = await measureClock(() =>
      sendPhoneHeartbeat(sender.sessionId, { isActive }),
    );
  } catch (error) {
    if (link !== sender) {
      return;
    }
    const status = error instanceof RequestError ? error.status : null;
    if (status === 403) {
      stopFilming('replaced');
    } else if (status === 404) {
      removeStored('localStorage', LINK_KEY);
      stopFilming('revoked');
    } else {
      updateState({ isOnline: false });
    }
    return;
  }
  if (link !== sender) {
    return;
  }
  clock = chooseClock(clock, measured);
  const isFirst = state.session === null;
  const isPreparing = measured.session.startedAt === null;
  updateState({
    session: measured.session,
    isOnline: true,
    // 시작한 뒤에는 사진을 받지 않는다.
    isIdCardOpen: state.isIdCardOpen && isPreparing,
    isDeskOpen: state.isDeskOpen && isPreparing,
    isSurroundingsOpen: state.isSurroundingsOpen && isPreparing,
    isPlacementOpen: state.isPlacementOpen && isPreparing,
  });
  if (isDone) {
    // 마지막 소식까지 보냈다. 더 할 일이 없다.
    link = null;
    removeStored('localStorage', LINK_KEY);
    return;
  }
  syncRecorder();
  liveSender.update(measured.session.live);
  if (isFirst && measured.session.endedAt === null) {
    // 새로고침했거나 브라우저를 다시 열었다. 녹화가 비지 않게 카메라를 바로 켠다.
    // 권한을 묻는 동안에도 소식은 계속 보내야 하므로 기다리지 않는다.
    turnOnCamera(isPreparing ? state.facing : readSelfFacing()).catch(
      reportError,
    );
  }
  if (isPreparing) {
    receivePlacementShot(measured.session.placementShotId);
    if (state.idCard === 'unknown') {
      checkPreparation(sender).catch(reportError);
    }
  }
}

/** 신분증, 책상, 주변을 찍고 있을 때 온 요청은 무시한다. 엉뚱한 곳이 찍히지 않게 한다. */
function receivePlacementShot(placementShotId: string | null): void {
  if (
    placementShotId !== null &&
    placementShotId !== lastShotId &&
    state.isCameraLive &&
    state.idCard !== 'unknown' &&
    !state.isIdCardOpen &&
    !state.isIdCardOut &&
    !state.isDeskOpen &&
    !state.isSurroundingsOpen
  ) {
    lastShotId = placementShotId;
    updateState({ pendingShotId: placementShotId, isPlacementOpen: true });
  }
}

/** 배치 화면이 요청을 받아 찍기 시작했다. 화면을 다시 열어도 또 찍지 않는다. */
export function takePendingShot(): void {
  updateState({ pendingShotId: null });
}

/**
 * 시작하기 전에 어디까지 준비했는지 확인해 남은 것만 이어서 하게 한다.
 * 응답이 늦어도 휴대폰이 끊긴 것으로 보이지 않도록, 소식을 보내는 쪽은 기다리지 않는다.
 */
async function checkPreparation(sender: PhoneLink): Promise<void> {
  if (checkingLink === sender) {
    return;
  }
  checkingLink = sender;
  let photos: ProctoringPhotos;
  try {
    photos = await findPhotos('phone', sender.sessionId);
  } catch {
    // 아직 모르는 채로 두면 다음 소식을 보낸 뒤에 다시 묻는다.
    return;
  } finally {
    if (checkingLink === sender) {
      checkingLink = null;
    }
  }
  if (link === sender && state.session?.startedAt === null) {
    const hasIdCard = photos.photos.some(({ kind }) => kind === 'id-card');
    updateState({
      photos,
      idCard: hasIdCard ? 'uploaded' : 'missing',
      isIdCardOpen: !hasIdCard,
      isDeskOpen: !hasFinishedDesk(photos),
      isSurroundingsOpen: !hasFinishedSurroundings(photos),
      isPlacementOpen: !hasFinishedPlacement(photos),
    });
  }
}

/** 사진을 올리고 넘어간 다음에 부른다. 새로 마친 단계는 닫는다. */
export async function refreshPhotos(): Promise<void> {
  const asked = link;
  if (!asked) {
    return;
  }
  const photos = await findPhotos('phone', asked.sessionId);
  if (link !== asked || state.session?.startedAt !== null) {
    return;
  }
  const isNewlyAccepted = (kind: CheckedPhotoKind) => {
    const acceptedId = getAcceptedId(photos, kind);
    return (
      acceptedId !== null && acceptedId !== getAcceptedId(state.photos, kind)
    );
  };
  updateState({
    photos,
    isDeskOpen:
      state.isDeskOpen && !(isNewlyAccepted('desk') && hasFinishedDesk(photos)),
    isSurroundingsOpen:
      state.isSurroundingsOpen && !isNewlyAccepted('surroundings'),
    isPlacementOpen: state.isPlacementOpen && !isNewlyAccepted('placement'),
  });
}

/** 책상을 다시 찍거나, 연습에서 건너뛴 책상을 찍는다. */
export function openDesk(): void {
  if (state.session?.startedAt === null) {
    updateState({ isDeskOpen: true, ...reopenPlacement() });
  }
}

export function closeDesk(): void {
  updateState({ isDeskOpen: false });
}

/** 올린 주변 영상을 다시 찍는다. */
export function openSurroundings(): void {
  if (state.session?.startedAt === null) {
    updateState({ isSurroundingsOpen: true, ...reopenPlacement() });
  }
}

export function closeSurroundings(): void {
  updateState({ isSurroundingsOpen: false });
}

export function openPlacement(): void {
  if (state.session?.startedAt === null) {
    updateState({ isPlacementOpen: true });
  }
}

export function closePlacement(): void {
  updateState({ isPlacementOpen: false });
}

/** 맞춰 둔 휴대폰을 다시 들었으면 이어서 배치를 다시 보여 준다. */
function reopenPlacement(): Pick<PhoneState, 'isPlacementOpen'> {
  return {
    isPlacementOpen:
      state.isPlacementOpen || hasFinishedPlacement(state.photos),
  };
}

/** 올린 신분증을 다시 찍거나, 연습에서 건너뛴 신분증을 찍는다. */
export function openIdCard(): void {
  // 누르는 사이에 시험이 시작되었으면 녹화를 멈추지 않는다.
  if (state.session?.startedAt === null) {
    updateState({ isIdCardOpen: true, ...reopenPlacement() });
  }
}

/** 신분증을 카메라 앞에 꺼낸다. */
export function takeOutIdCard(): void {
  updateState({ isIdCardOut: true });
  writeStored('localStorage', ID_CARD_OUT_KEY, true);
  beat();
}

/** 신분증을 찍는 화면을 닫는다. 꺼낸 적이 있으면 이어서 치웠는지 확인한다. */
export function closeIdCard(): void {
  updateState({ isIdCardOpen: false });
}

export function finishIdCard(): void {
  updateState({ idCard: 'uploaded', isIdCardOpen: false });
}

/** 응시자가 신분증을 치웠다고 눌렀다. 이미 시험이 시작되었으면 이때부터 녹화한다. */
export function confirmIdCardPutAway(): void {
  updateState({ isIdCardOut: false });
  removeStored('localStorage', ID_CARD_OUT_KEY);
  syncRecorder();
  beat();
}

/** 이미 켜는 중이면 다시 켜지 않는다. */
export async function turnOnCamera(
  facing: CameraFacing = state.facing,
): Promise<void> {
  if (state.isCameraOpening) {
    return;
  }
  // iPhone은 카메라를 한 번에 하나만 열므로 먼저 닫는다.
  closeCamera();
  updateState({ isCameraOpening: true, facing });
  const opener = link;
  const result = await connectPhoneCamera(facing);
  updateState({ isCameraOpening: false });
  if (!result.success) {
    updateState({ cameraError: result.message });
    return;
  }
  const { stream } = result;
  if (link !== opener || state.session?.endedAt) {
    stopStream(stream);
    return;
  }
  if (state.facing !== facing) {
    // 켜는 사이에 다른 카메라를 쓰는 단계로 넘어갔다.
    stopStream(stream);
    await turnOnCamera();
    return;
  }
  for (const track of stream.getVideoTracks()) {
    for (const event of ['ended', 'mute', 'unmute']) {
      track.addEventListener(event, () => handleCameraChange(stream));
    }
  }
  updateState({ stream, cameraError: null, hasRecorderFailed: false });
  handleCameraChange(stream);
  await holdScreen();
}

/** 옆모습은 화면을 보며 자리를 맞출 수 있게 앞면으로 시작한다. */
function readSelfFacing(): CameraFacing {
  return (
    readStored(
      'localStorage',
      SELF_FACING_KEY,
      z.enum(['environment', 'user']),
    ) ?? 'user'
  );
}

/** 단계가 바뀔 때 부른다. 주변을 비출 때는 뒷면, 옆모습을 찍을 때는 앞면이나 응시자가 고른 카메라로 바꾼다. */
export async function matchCamera(phase: PhonePhase): Promise<void> {
  const use = getCameraUse(phase);
  if (use === null) {
    return;
  }
  const facing = use === 'self' ? readSelfFacing() : 'environment';
  if (facing === state.facing) {
    return;
  }
  if (state.stream) {
    await turnOnCamera(facing);
  } else {
    // 켜는 중이면 다 켜진 다음에 바꾼다.
    updateState({ facing });
  }
}

export function switchCamera(): Promise<void> {
  const facing = state.facing === 'environment' ? 'user' : 'environment';
  if (getCameraUse(getPhonePhase(state)) === 'self') {
    writeStored('localStorage', SELF_FACING_KEY, facing);
  }
  return turnOnCamera(facing);
}

function closeCamera(): void {
  const { stream } = state;
  stopRecorder();
  if (stream) {
    updateState({ stream: null, isCameraLive: false });
    stopStream(stream);
  }
}

function handleCameraChange(stream: MediaStream): void {
  if (state.stream !== stream) {
    return;
  }
  updateState({ isCameraLive: isLive(stream) });
  syncRecorder();
  beat();
  if (stream.getVideoTracks().some((track) => track.readyState === 'ended')) {
    scheduleCameraRecovery();
  }
}

/** 화면이 가려지면 검은 영상만 들어오므로 카메라가 멈춘 것으로 본다. */
function isLive(stream: MediaStream): boolean {
  return (
    document.visibilityState === 'visible' &&
    stream
      .getVideoTracks()
      .every((track) => track.readyState === 'live' && !track.muted)
  );
}

function handleVisibility(): void {
  if (state.stream) {
    handleCameraChange(state.stream);
  } else {
    beat();
  }
  if (document.visibilityState === 'visible' && state.stream) {
    scheduleCameraRecovery();
    holdScreen().catch(reportError);
  }
}

async function holdScreen(): Promise<void> {
  const isScreenKeptOn = await keepScreenOn(() =>
    updateState({ isScreenKeptOn: false }),
  );
  updateState({ isScreenKeptOn });
}

/** 스스로 돌아오지 않은 카메라를 다시 연다. */
function scheduleCameraRecovery(): void {
  setTimeout(() => {
    if (
      document.visibilityState === 'visible' &&
      state.stream &&
      !isLive(state.stream)
    ) {
      turnOnCamera().catch(reportError);
    }
  }, CAMERA_RECOVERY_MS);
}

/** 감독과 카메라의 상태에 맞춰 녹화를 켜거나 끈다. 여러 번 불러도 된다. */
function syncRecorder(): void {
  const { session, stream, isCameraLive, hasRecorderFailed, isIdCardOut } =
    state;
  if (session?.endedAt) {
    finish().catch(reportError);
  } else if (
    session?.mode === 'exam' &&
    session.startedAt &&
    stream &&
    isCameraLive &&
    !hasRecorderFailed &&
    // 신분증이 아직 카메라 앞에 있을 수 있다.
    !isIdCardOut
  ) {
    recorder ??= createRecorder(session.id, stream);
  } else {
    stopRecorder();
  }
  // 녹화할 수 없는 동안에는 실시간으로도 보내지 않는다.
  liveSender.setTracks({
    phone: recorder ? stream?.getVideoTracks()[0] : null,
  });
}

function createRecorder(
  sessionId: string,
  stream: MediaStream,
): ChannelRecorder {
  return new ChannelRecorder({
    stream,
    videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    getNow: () => Date.now() + (clock?.clockOffsetMs ?? 0),
    onRecorded: (recorded) =>
      uploader.addSegment(createStoredSegment(sessionId, 'phone', recorded)),
    onFailed: () => {
      if (state.stream === stream) {
        // 카메라를 다시 켤 때까지 멈춘다. 컴퓨터 화면에도 촬영하지 않는 것으로 알린다.
        updateState({ hasRecorderFailed: true });
        syncRecorder();
        beat();
      }
    },
  });
}

function stopRecorder(): void {
  if (recorder) {
    const stopped = recorder.stop();
    recorder = null;
    recorderStopped = Promise.all([recorderStopped, stopped]).then(
      () => undefined,
    );
  }
}

async function finish(): Promise<void> {
  if (isFinishing) {
    return;
  }
  isFinishing = true;
  liveSender.close();
  const finished = link;
  closeCamera();
  await recorderStopped;
  await uploader.waitForSaves();
  await letScreenTurnOff();
  if (link !== finished) {
    return;
  }
  updateState({ isFinished: true });
  beat();
}
