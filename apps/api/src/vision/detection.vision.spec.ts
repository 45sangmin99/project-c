import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { InvalidImageError } from './errors.js';
import { ensureFile } from './model-files.js';
import { VisionModule } from './vision.module.js';
import { VisionService } from './vision.service.js';

// 실제 모델로 예시 사진의 얼굴을 센다. 처음 한 번은 모델과 사진을 .local에 받는다. 물건은 휴대폰이 찾는다.

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
/** 처음에는 모델도 받는다. */
const SLOW = { timeout: DOWNLOAD_TIMEOUT_MS };
const PHOTOS_FOLDER = new URL('../../.local/test-photos/', import.meta.url);
const COMMONS = 'https://thumb.wikimedia.org/wikipedia/commons/thumb';

const photos = {
  // 노트북, 공책, 휴대폰, 커피잔. Free-Photos(Pixabay), CC0
  desk: {
    url: `${COMMONS}/3/38/Home-office-336377.jpg/1280px-Home-office-336377.jpg`,
    sha256: 'f735586ac649af3a453ec44c7d1805767085d0b179d31b36a602fdaf7d380caf',
  },
  // 内閣官房内閣広報室, CC BY 4.0
  onePerson: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/1/1c/20200326tv_kaigi02_%28cropped%29.jpg',
    sha256: '20c42fd0dec6901970182cc73e8b30f2c66f5e9cb8d6767245e4636b7ec2722c',
  },
  // Shixart1985, CC BY 2.0
  twoPeople: {
    url: `${COMMONS}/9/9e/Beautiful_senior_couple_working_on_laptop_in_the_garden.jpg/1280px-Beautiful_senior_couple_working_on_laptop_in_the_garden.jpg`,
    sha256: 'c42e83fe918a2cbf1c7dadc27d518cd729f1f9a8b653f1425711f5a0e1349559',
  },
};

let module: TestingModule;
let vision: VisionService;

beforeAll(async () => {
  module = await Test.createTestingModule({
    imports: [VisionModule],
  }).compile();
  vision = module.get(VisionService);
  for (const name of Object.keys(photos) as (keyof typeof photos)[]) {
    await ensureFile({ ...photos[name], path: getPhotoPath(name) });
  }
}, DOWNLOAD_TIMEOUT_MS);

afterAll(async () => {
  await module.close();
});

const getPhotoPath = (name: keyof typeof photos) =>
  fileURLToPath(new URL(`${name}.jpg`, PHOTOS_FOLDER));

const readPhoto = (name: keyof typeof photos) => readFile(getPhotoPath(name));

test.for([
  ['desk', 0],
  ['onePerson', 1],
  ['twoPeople', 2],
] as const)('%s 사진의 얼굴은 %i명이다', SLOW, async ([name, count]) => {
  expect(await vision.countFaces(await readPhoto(name))).toBe(count);
});

test('읽을 수 없는 사진은 InvalidImageError로 알린다', async () => {
  const broken = Buffer.from('사진이 아닌 내용');

  await expect(vision.countFaces(broken)).rejects.toThrow(InvalidImageError);
});
