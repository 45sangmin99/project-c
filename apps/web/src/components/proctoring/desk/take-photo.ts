import {
  createPhotoCanvas,
  discardCanvas,
  encodeJpeg,
  getPen,
} from '../identity/photo-canvas';

/** 물건을 찾는 모델은 960px로 줄여 본다. 담당자가 크게 볼 수 있도록 조금 더 남긴다. */
const MAX_SIZE = 1600;
/** 앞 단계에서 막 넘어오면 카메라가 켜져 있어도 첫 장면이 잠깐 뒤에 들어온다. */
const FIRST_FRAME_TIMEOUT_MS = 3000;

/** 카메라 화면에 보이는 그대로 사진으로 만든다. */
export async function takePhoto(
  video: HTMLVideoElement,
  maxSize = MAX_SIZE,
): Promise<Blob> {
  await waitForFirstFrame(video);
  const { videoWidth, videoHeight } = video;
  const scale = Math.min(1, maxSize / Math.max(videoWidth, videoHeight));
  const canvas = createPhotoCanvas(
    Math.round(videoWidth * scale),
    Math.round(videoHeight * scale),
  );
  getPen(canvas).drawImage(video, 0, 0, canvas.width, canvas.height);
  const photo = await encodeJpeg(canvas);
  discardCanvas(canvas);
  return photo;
}

function waitForFirstFrame(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= video.HAVE_CURRENT_DATA) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      video.removeEventListener('loadeddata', finish);
      reject(new Error('카메라에서 화면이 들어오지 않습니다.'));
    }, FIRST_FRAME_TIMEOUT_MS);
    function finish(): void {
      clearTimeout(timer);
      resolve();
    }
    video.addEventListener('loadeddata', finish, { once: true });
  });
}
