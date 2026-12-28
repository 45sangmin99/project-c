import {
  createPhotoCanvas,
  discardCanvas,
  encodeJpeg,
  getPen,
} from './photo-canvas';

/** 웹캠의 지금 모습을 사진으로 만든다. 화면의 미리보기와 달리 좌우를 뒤집지 않는다. */
export async function takeFacePhoto(stream: MediaStream): Promise<Blob> {
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  try {
    // 첫 장면이 들어온 다음에 끝난다.
    await video.play();
    const canvas = createPhotoCanvas(video.videoWidth, video.videoHeight);
    getPen(canvas).drawImage(video, 0, 0);
    const photo = await encodeJpeg(canvas);
    discardCanvas(canvas);
    return photo;
  } finally {
    video.srcObject = null;
  }
}
