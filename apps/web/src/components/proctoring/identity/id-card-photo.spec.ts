import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { drawNumberCard } from '../vision/number-line.fixture';
import {
  findCardFrame,
  findMaskedPixels,
  type IdCardKind,
} from './id-card-layout';
import { paintMask, takeMaskedPhoto, widenMasks } from './id-card-photo';
import { uploadPhoto } from './photo-api';
import { discardCanvas, encodeJpeg } from './photo-canvas';

// Node에는 캔버스가 없어 픽셀을 배열에 담는 가짜를 쓴다. 픽셀마다 다른 값을 넣어 어디서 온 픽셀인지 구별한다.

const CAMERA = { width: 430, height: 300 };
const MASKED = 0;
const SESSION_ID = '019b5a00-0000-7000-8000-000000000000';

/** 카메라에 보이는 픽셀의 값. 0은 칠한 픽셀이라 쓰지 않는다. */
function getCameraPixel(x: number, y: number): number {
  return Math.floor(y) * CAMERA.width + Math.floor(x) + 1;
}

class FakeCanvas {
  private pixels = new Uint32Array(0);
  private size = { width: 0, height: 0 };

  get width(): number {
    return this.size.width;
  }

  set width(width: number) {
    this.resize({ ...this.size, width });
  }

  get height(): number {
    return this.size.height;
  }

  set height(height: number) {
    this.resize({ ...this.size, height });
  }

  /** 진짜 캔버스처럼 크기를 바꾸면 모두 지운다. */
  private resize(size: { width: number; height: number }): void {
    this.size = size;
    this.pixels = new Uint32Array(size.width * size.height);
  }

  getContext() {
    const start = { x: 0, y: 0 };
    const end = { x: 0, y: 0 };
    return {
      lineWidth: 0,
      // 기본은 글자가 보이지 않는 카드다. 줄을 찾지 못해 넓게 가린다.
      getImageData: () => readCard(this),
      drawImage: (_: unknown, ...area: number[]) => this.drawCamera(area),
      fillRect: (x: number, y: number, width: number, height: number) =>
        this.fill(
          (px, py) => px >= x && px < x + width && py >= y && py < y + height,
        ),
      beginPath: () => undefined,
      moveTo: (x: number, y: number) => Object.assign(start, { x, y }),
      lineTo: (x: number, y: number) => Object.assign(end, { x, y }),
      stroke: () =>
        this.fill(
          (px, py) =>
            px >= start.x && px <= end.x && Math.abs(py - start.y) <= 1,
        ),
    };
  }

  private drawCamera(area: number[]): void {
    const [sx, sy, sWidth, sHeight, x, y, width, height] = area;
    expect([x, y, width, height]).toEqual([0, 0, this.width, this.height]);
    this.pixels = this.pixels.map((_, index) =>
      getCameraPixel(
        sx + (((index % width) + 0.5) / width) * sWidth,
        sy + ((Math.floor(index / width) + 0.5) / height) * sHeight,
      ),
    );
  }

  private fill(isInside: (x: number, y: number) => boolean): void {
    this.pixels = this.pixels.map((pixel, index) =>
      isInside(index % this.width, Math.floor(index / this.width))
        ? MASKED
        : pixel,
    );
  }

  /** 이 자리에서 칠하지 않은 픽셀의 수 */
  countVisible(
    left: number,
    top: number,
    width: number,
    height: number,
  ): number {
    return this.pixels.filter((pixel, index) => {
      const x = index % this.width;
      const y = Math.floor(index / this.width);
      return (
        pixel !== MASKED &&
        x >= left &&
        x < left + width &&
        y >= top &&
        y < top + height
      );
    }).length;
  }

  /** 픽셀을 그대로 담아, 올라간 파일에서 다시 읽을 수 있게 한다. */
  toBlob(callback: (image: Blob) => void, type: string): void {
    callback(new Blob([this.pixels.slice()], { type }));
  }
}

const video = {
  videoWidth: CAMERA.width,
  videoHeight: CAMERA.height,
} as HTMLVideoElement;
/** 주민등록번호 줄을 찾을 때 읽는 그림 */
let readCard: (size: { width: number; height: number }) => unknown;
/** 이 기기에서 나간 요청 */
let requests: Request[];
/** 사진을 찍고 올리는 동안 만든 캔버스 */
let canvases: FakeCanvas[];

beforeEach(() => {
  requests = [];
  canvases = [];
  readCard = (size) => drawNumberCard(size, { kind: 'resident', shiftY: 2 });
  vi.stubGlobal('document', {
    createElement: (name: string) => {
      expect(name).toBe('canvas');
      const canvas = new FakeCanvas();
      canvases.push(canvas);
      return canvas;
    },
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const request = new Request(new URL(url, 'https://phone.test'), init);
    requests.push(request);
    if (request.method === 'PUT') {
      return new Response(null, { status: 200 });
    }
    return url.endsWith('/confirm')
      ? new Response(null, { status: 204 })
      : Response.json({ uploadUrl: 'https://storage.test/photo' });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const FACE_PHOTO_ID = '019b5a00-0000-7000-8000-00000000000f';

async function uploadIdCard(photo: HTMLCanvasElement): Promise<void> {
  await uploadPhoto({
    device: 'phone',
    sessionId: SESSION_ID,
    kind: 'id-card',
    image: await encodeJpeg(photo),
    faceMatch: { facePhotoId: FACE_PHOTO_ID, similarity: 0.5 },
  });
}

async function readPixels(request: Request): Promise<Uint32Array> {
  return new Uint32Array(await request.arrayBuffer());
}

test.each<IdCardKind>(['resident', 'driver'])(
  '%s: 요청을 모두 모아도 가릴 자리의 픽셀은 나가지 않는다',
  async (kind) => {
    const { photo, masking } = takeMaskedPhoto(video, kind);
    const { width, height } = photo;

    await uploadIdCard(photo);

    const images = requests.filter(({ method }) => method === 'PUT');
    expect(images).toHaveLength(1);
    const pixels = await readPixels(images[0]);
    expect(pixels).toHaveLength(width * height);
    const masks = findMaskedPixels(masking, { width, height });
    const frame = findCardFrame(CAMERA);
    let visibleCount = 0;
    pixels.forEach((pixel, index) => {
      const x = index % width;
      const y = Math.floor(index / width);
      const isMasked = masks.some(
        (mask) =>
          x >= mask.x &&
          x < mask.x + mask.width &&
          y >= mask.y &&
          y < mask.y + mask.height,
      );
      if (isMasked !== (pixel === MASKED)) {
        throw new Error(`(${x}, ${y})의 픽셀이 ${pixel}입니다.`);
      }
      visibleCount += isMasked ? 0 : 1;
    });
    // 모두 검게 칠해 통과하지 않는다. 틀 바깥도 들어가지 않는다.
    expect(visibleCount / pixels.length).toBeGreaterThan(0.25);
    expect(pixels[0]).toBe(getCameraPixel(frame.x + 0.5, frame.y + 0.5));

    // 나머지 요청에는 사진의 이름과 크기, 얼굴 사진과 비슷한 정도만 있다. 얼굴의 특징은 나가지 않는다.
    const others = requests.filter(({ method }) => method !== 'PUT');
    const bodies = await Promise.all(others.map((request) => request.text()));
    expect(
      bodies.map((body) => (body === '' ? null : JSON.parse(body))),
    ).toEqual([
      {
        id: expect.any(String),
        kind: 'id-card',
        mimeType: 'image/jpeg',
        byteSize: pixels.byteLength,
        foundObjects: null,
        faceMatch: { facePhotoId: FACE_PHOTO_ID, similarity: 0.5 },
      },
      null,
    ]);
  },
);

test('찍는 함수가 끝났을 때 칠하지 않은 픽셀은 어디에도 없다', () => {
  // 픽셀을 다른 곳으로 옮기는 방법을 쓰면 실패한다.
  const copyPixels = vi.fn();
  vi.stubGlobal('createImageBitmap', copyPixels);
  vi.stubGlobal('ImageCapture', copyPixels);
  vi.stubGlobal('OffscreenCanvas', copyPixels);
  const encode = vi.spyOn(FakeCanvas.prototype, 'toBlob');

  // 기다리는 곳이 없으므로 칠하기 전의 캔버스를 다른 코드가 볼 수 없다.
  const { photo, masking } = takeMaskedPhoto(video, 'resident');

  expect(canvases).toEqual([photo]);
  expect(encode).not.toHaveBeenCalled();
  expect(copyPixels).not.toHaveBeenCalled();
  const [canvas] = canvases;
  for (const { x, y, width, height } of findMaskedPixels(masking, photo)) {
    expect(canvas.countVisible(x, y, width, height)).toBe(0);
  }
});

test('틀에서 벗어나도 주민등록번호 줄을 찾으면 생년월일은 보이고 뒷자리는 가려진다', () => {
  readCard = (size) =>
    drawNumberCard(size, { kind: 'resident', shiftX: 0.03, shiftY: 0.02 });

  const { photo, masking } = takeMaskedPhoto(video, 'resident');

  expect(masking.shift).not.toBeNull();
  const { width, height } = photo;
  const y = Math.round(0.42 * height);
  const count = (from: number, to: number) =>
    canvases[0].countVisible(
      Math.round(from * width),
      y,
      Math.round((to - from) * width),
      Math.round(0.04 * height),
    );
  expect(count(0.133, 0.291)).toBe(
    Math.round(0.158 * width) * Math.round(0.04 * height),
  );
  expect(count(0.332, 0.522)).toBe(0);
});

test('손가락으로 칠한 자리도 올라간 사진에서 가려진다', async () => {
  const { photo } = takeMaskedPhoto(video, 'resident');
  const { width } = photo;

  // 이름이 있는 줄을 가로로 문지른다.
  const y = Math.round(photo.height * 0.3);
  paintMask(photo, { x: 10, y }, { x: 60, y });
  await uploadIdCard(photo);

  const [image] = requests.filter(({ method }) => method === 'PUT');
  const row = (await readPixels(image)).slice(y * width, (y + 1) * width);
  expect(row.slice(10, 61).every((pixel) => pixel === MASKED)).toBe(true);
  expect(row[5]).not.toBe(MASKED);
});

test('자리를 넓히면 둘레가 더 가려진 사진이 올라간다', async () => {
  const { photo, masking } = takeMaskedPhoto(video, 'driver');
  const [before] = findMaskedPixels(masking, photo);
  const above = {
    x: before.x,
    y: before.y - 2,
    width: before.width,
    height: 2,
  };
  const count = () =>
    canvases[0].countVisible(above.x, above.y, above.width, above.height);
  expect(count()).toBe(above.width * above.height);

  widenMasks(photo, masking, 1);

  expect(count()).toBe(0);
  await uploadIdCard(photo);
  const [image] = requests.filter(({ method }) => method === 'PUT');
  const pixels = await readPixels(image);
  expect(pixels[above.y * photo.width + above.x]).toBe(MASKED);
});

test('버리면 메모리에 픽셀이 남지 않는다', async () => {
  const { photo } = takeMaskedPhoto(video, 'driver');

  discardCanvas(photo);

  expect((await encodeJpeg(photo)).size).toBe(0);
});
