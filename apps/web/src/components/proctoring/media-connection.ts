export type ConnectionResult =
  | { readonly success: true; readonly stream: MediaStream }
  | { readonly success: false; readonly message: string };

/** TypeScript의 DOM 타입에 아직 없는 Chrome과 Edge의 설정 */
interface ScreenShareOptions extends DisplayMediaStreamOptions {
  readonly monitorTypeSurfaces: 'include';
  readonly selfBrowserSurface: 'exclude';
  readonly surfaceSwitching: 'exclude';
}

const SCREEN_OPTIONS: ScreenShareOptions = {
  video: {
    displaySurface: 'monitor',
    // 글자를 읽을 수 있으면 되므로 움직임보다 해상도에 용량을 쓴다.
    frameRate: { ideal: 5, max: 10 },
    height: { max: 1080 },
  },
  audio: false,
  monitorTypeSurfaces: 'include',
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'exclude',
};

const CAMERA_OPTIONS: MediaStreamConstraints = {
  video: { width: 640, height: 360, frameRate: { ideal: 15 } },
  audio: true,
};

/** environment는 뒷면, user는 앞면 카메라다. */
export type CameraFacing = 'environment' | 'user';

/** 카메라와 화면 공유를 모두 쓸 수 있는 브라우저인지 확인한다. */
export function findBrowserIssue(): string | null {
  if (!window.isSecureContext) {
    return '이 주소에서는 카메라를 쓸 수 없습니다. https로 시작하는 주소로 접속해 주세요.';
  }
  // 전체 화면을 골랐는지는 Chrome과 Edge에서만 확실히 알 수 있다.
  return 'userAgentData' in navigator &&
    'getDisplayMedia' in navigator.mediaDevices
    ? null
    : '컴퓨터의 Chrome이나 Edge로 접속해 주세요.';
}

export function hasSecondMonitor(): boolean {
  return 'isExtended' in window.screen && window.screen.isExtended === true;
}

export async function connectScreen(): Promise<ConnectionResult> {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia(SCREEN_OPTIONS);
    const [track] = stream.getVideoTracks();
    if (track.getSettings().displaySurface === 'monitor') {
      return { success: true, stream };
    }
    stopStream(stream);
    return {
      success: false,
      message: '창이나 탭이 아니라 “전체 화면”을 골라 주세요.',
    };
  } catch (error) {
    return { success: false, message: describeError(error, '화면 공유') };
  }
}

export async function connectCamera(): Promise<ConnectionResult> {
  try {
    return {
      success: true,
      stream: await navigator.mediaDevices.getUserMedia(CAMERA_OPTIONS),
    };
  } catch (error) {
    return { success: false, message: describeError(error, '웹캠과 마이크') };
  }
}

/** 메신저 같은 앱 안에서 연 화면과 오래된 브라우저(iOS 15 등)에서는 녹화할 수 없다. */
export function canRecordOnPhone(): boolean {
  return (
    window.isSecureContext &&
    'mediaDevices' in navigator &&
    'MediaRecorder' in window &&
    'timeout' in AbortSignal
  );
}

/** 소리는 웹캠에서 이미 녹음하므로 받지 않는다. */
export async function connectPhoneCamera(
  facing: CameraFacing,
): Promise<ConnectionResult> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 640 },
        height: { ideal: 360 },
        frameRate: { ideal: 15 },
      },
      audio: false,
    });
    return { success: true, stream };
  } catch (error) {
    return { success: false, message: describeError(error, '카메라') };
  }
}

export function stopStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

function describeError(error: unknown, device: string): string {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
      return `${device} 권한이 허용되지 않았습니다. 다시 눌러 허용해 주세요. 묻는 창이 뜨지 않으면 브라우저와 운영체제의 설정에서 권한을 켜 주세요.`;
    case 'NotFoundError':
      return `연결된 ${device}를 찾지 못했습니다. 장치를 연결하고 다시 눌러 주세요.`;
    case 'NotReadableError':
      return `다른 프로그램이 ${device}를 쓰고 있습니다. 그 프로그램을 끄고 다시 눌러 주세요.`;
    default:
      return `${device}를 연결하지 못했습니다. 다시 눌러 주세요.`;
  }
}
