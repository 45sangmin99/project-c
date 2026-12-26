import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { deskObjects } from './desk-objects.js';
import { placementParts } from './placement-parts.js';
import { InvalidImageError } from './errors.js';
import { ensureFile } from './model-files.js';
import { VisionModule } from './vision.module.js';
import { VisionService } from './vision.service.js';

// 실제 모델로 예시 사진을 확인한다. 처음 한 번은 모델(약 620MB)과 사진을 .local에 받는다.

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
/** 물건 찾기는 한 장에 몇 초가 걸리고, 처음에는 모델도 받는다. */
const SLOW = { timeout: DOWNLOAD_TIMEOUT_MS };
const PHOTOS_FOLDER = new URL('../../.local/test-photos/', import.meta.url);
const COMMONS = 'https://thumb.wikimedia.org/wikipedia/commons/thumb';

const photos = {
  // 노트북, 공책, 휴대폰, 커피잔. Free-Photos(Pixabay), CC0
  desk: {
    url: `${COMMONS}/3/38/Home-office-336377.jpg/1280px-Home-office-336377.jpg`,
    sha256: 'f735586ac649af3a453ec44c7d1805767085d0b179d31b36a602fdaf7d380caf',
  },
  // 컴퓨터와 필기구만 있는 책상. Norbert Levajsics, CC0
  cleanDesk: {
    url: `${COMMONS}/d/d6/Winter_Workspace_%28Unsplash%29.jpg/1280px-Winter_Workspace_%28Unsplash%29.jpg`,
    sha256: '58174480eacda5313889e32110a1a75cade4dabf09414a483b8bfcae0443a9f4',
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

test('책상 위의 휴대폰과 책을 찾고 위치를 돌려준다', SLOW, async () => {
  const objects = await vision.findObjects(
    await readPhoto('desk'),
    deskObjects,
  );

  expect(objects.map(({ name }) => name).toSorted()).toEqual(['book', 'phone']);
  const phone = objects.find(({ name }) => name === 'phone')!;
  // 휴대폰은 오른쪽 아래에 있다.
  expect(phone.box.x).toBeCloseTo(0.7, 1);
  expect(phone.box.y).toBeCloseTo(0.57, 1);
});

test('사람과 모니터가 있는지 구별한다', SLOW, async () => {
  const find = async (name: keyof typeof photos) => {
    const parts = await vision.findObjects(
      await readPhoto(name),
      placementParts,
    );
    return new Set(parts.map((part) => part.name));
  };

  expect(await find('onePerson')).toContain('person');
  const desk = await find('cleanDesk');
  expect(desk).toContain('monitor');
  expect(desk).not.toContain('person');
  expect(desk).not.toContain('hand');
});

test('치울 것이 없는 책상에서는 찾지 않는다', SLOW, async () => {
  const objects = await vision.findObjects(
    await readPhoto('cleanDesk'),
    deskObjects,
  );

  expect(objects).toEqual([]);
});

test('읽을 수 없는 사진은 InvalidImageError로 알린다', async () => {
  const broken = Buffer.from('사진이 아닌 내용');

  await expect(vision.countFaces(broken)).rejects.toThrow(InvalidImageError);
  await expect(vision.findObjects(broken, deskObjects)).rejects.toThrow(
    InvalidImageError,
  );
});

test('물건을 찾는 동안에도 다른 요청을 처리한다', SLOW, async () => {
  const photo = await readPhoto('desk');
  let isSearching = true;
  const search = vision.findObjects(photo, deskObjects).finally(() => {
    isSearching = false;
  });

  let longestDelayMs = 0;
  while (isSearching) {
    const startedAt = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 5));
    longestDelayMs = Math.max(longestDelayMs, performance.now() - startedAt);
  }
  await search;

  // 추론에는 몇 초가 걸린다. 이벤트 루프에서 돌리면 그동안 타이머가 멈춘다.
  expect(longestDelayMs).toBeLessThan(500);
});
