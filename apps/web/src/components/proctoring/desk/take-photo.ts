import {
  createPhotoCanvas,
  discardCanvas,
  encodeJpeg,
  getPen,
} from '../identity/photo-canvas';

/** 물건을 찾는 모델은 960px로 줄여 본다. 담당자가 크게 볼 수 있도록 조금 더 남긴다. */
const MAX_SIZE = 1600;

/** 카메라 화면에 보이는 그대로 사진으로 만든다. */
export async function takePhoto(video: HTMLVideoElement): Promise<Blob> {
  const { videoWidth, videoHeight } = video;
  if (videoWidth === 0) {
    throw new Error('카메라에서 아직 화면이 들어오지 않습니다.');
  }
  const scale = Math.min(1, MAX_SIZE / Math.max(videoWidth, videoHeight));
  const canvas = createPhotoCanvas(
    Math.round(videoWidth * scale),
    Math.round(videoHeight * scale),
  );
  getPen(canvas).drawImage(video, 0, 0, canvas.width, canvas.height);
  const photo = await encodeJpeg(canvas);
  discardCanvas(canvas);
  return photo;
}
