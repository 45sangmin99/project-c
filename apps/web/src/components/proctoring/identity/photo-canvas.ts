/** 사진을 그릴 캔버스를 만든다. */
export function createPhotoCanvas(
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function getPen(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const pen = canvas.getContext('2d');
  if (!pen) {
    throw new Error('캔버스에 그릴 수 없습니다.');
  }
  return pen;
}

/** 캔버스의 픽셀만으로 새 파일을 만든다. 카메라가 남기는 EXIF나 위치 정보가 들어가지 않는다. */
export function encodeJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (image) => {
        // JPEG를 만들지 못하는 브라우저는 PNG로 돌려준다.
        if (image?.type === 'image/jpeg') {
          resolve(image);
        } else {
          reject(new Error('사진 파일을 만들지 못했습니다.'));
        }
      },
      'image/jpeg',
      0.9,
    );
  });
}

/** 크기를 0으로 바꾸면 픽셀이 바로 사라진다. 참조가 없어지기를 기다리지 않는다. */
export function discardCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
