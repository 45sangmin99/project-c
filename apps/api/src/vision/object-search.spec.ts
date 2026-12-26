import sharp from 'sharp';
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { DESK_TEXT_SCALE, deskTexts, MAX_CANDIDATES } from './desk-objects.js';
import { InvalidImageError, ModelUnavailableError } from './errors.js';
import type { ModelOptions } from './model-runner.js';
import { classifierModel, detectorModel } from './models.js';
import type { Tensors } from './onnx-worker.js';
import { VisionService } from './vision.service.js';

// 모델을 돌리지 않고, 두 모델의 결과를 어떻게 잇는지 본다. 실제 모델은 detection.vision.spec.ts에서 확인한다.

type FakeModel = (inputs: Tensors) => Tensors;
const models = vi.hoisted(() => new Map<unknown, FakeModel>());

vi.mock('./model-runner.js', () => ({
  ModelRunner: class {
    constructor(private readonly options: ModelOptions) {}

    async prepare() {
      this.getModel();
    }

    run<T>(task: (infer: (inputs: Tensors) => Promise<Tensors>) => Promise<T>) {
      return task(async (inputs) => this.getModel()(inputs));
    }

    private getModel(): FakeModel {
      const model = models.get(this.options.file);
      if (!model) {
        throw new ModelUnavailableError('모델을 받지 못했습니다');
      }
      return model;
    }
  },
}));

const PHONE = 62;
const PERSON = 1;
const LAPTOP = 74;
const phoneText = deskTexts.find(({ name }) => name === 'phone')!.vector;
const otherText = deskTexts.find(({ name }) => name === null)!.vector;

let photo: Buffer;
let vision: VisionService;
const classify = vi.fn<FakeModel>();

beforeAll(async () => {
  photo = await sharp({
    create: { width: 60, height: 40, channels: 3, background: '#ffffff' },
  })
    .jpeg()
    .toBuffer();
});

beforeEach(() => {
  models.clear();
  classify.mockReset();
  models.set(classifierModel, classify);
  vision = new VisionService();
});

/** 물건마다 겹치지 않는 자리에서 찾는다. */
function detect(objects: { classId: number; score: number }[]): void {
  const classCount = 366;
  const logits = new Float32Array(objects.length * classCount).fill(-20);
  objects.forEach(({ classId, score }, place) => {
    logits[place * classCount + classId] = Math.log(score / (1 - score));
  });
  models.set(detectorModel, () => ({
    logits: { data: logits, dims: [1, objects.length, classCount] },
    pred_boxes: {
      data: Float32Array.from(
        objects.flatMap((_, place) => [place / objects.length, 0.5, 0.01, 0.2]),
      ),
      dims: [1, objects.length, 4],
    },
  }));
}

const createVectors = (vectors: Float32Array[]): Tensors => ({
  pooler_output: {
    data: Float32Array.from(vectors.flatMap((vector) => [...vector])),
    dims: [vectors.length, 768],
  },
});

test('후보를 한 번에 다시 확인해, 그 물건일 확률이 낮은 것은 빼고 확률을 점수로 쓴다', async () => {
  detect([
    { classId: PHONE, score: 0.9 },
    { classId: PHONE, score: 0.2 },
  ]);
  classify.mockReturnValue(createVectors([otherText, phoneText]));

  const objects = await vision.findDeskObjects(photo);

  expect(classify).toHaveBeenCalledTimes(1);
  expect(classify.mock.calls[0][0].pixel_values.dims).toEqual([2, 3, 224, 224]);
  expect(objects).toHaveLength(1);
  expect(objects[0].name).toBe('phone');
  // D-FINE의 점수(0.2)가 아니다.
  expect(objects[0].score).toBeGreaterThan(0.4);
  expect(objects[0].box.x).toBeCloseTo(0.495);
  expect(DESK_TEXT_SCALE).toBeCloseTo(112.67, 2);
});

test('확률이 높은 것부터 돌려준다', async () => {
  detect([
    { classId: PHONE, score: 0.9 },
    { classId: PHONE, score: 0.5 },
  ]);
  // 다른 물건 쪽으로 조금 기울이면 확률이 낮아진다.
  const tilted = phoneText.map((value, i) => value + 0.8 * otherText[i]);
  classify.mockReturnValue(createVectors([tilted, phoneText]));

  const objects = await vision.findDeskObjects(photo);

  expect(objects).toHaveLength(2);
  expect(objects[0].score).toBeGreaterThan(objects[1].score);
  expect(objects[0].box.x).toBeGreaterThan(objects[1].box.x);
});

test('사진 끝에 걸친 물건의 상자는 사진 안으로 자른다', async () => {
  detect([{ classId: PHONE, score: 0.9 }]);
  classify.mockReturnValue(createVectors([phoneText]));

  const [{ box }] = await vision.findDeskObjects(photo);

  expect(box.x).toBe(0);
  expect(box.width).toBeCloseTo(0.005);
});

// 번호는 Objects365의 분류를 따른다. 틀리면 그 물건을 알림 없이 놓친다.
test.for([
  ['Cell Phone', 62, 'phone'],
  ['Book', 19, 'book'],
  ['Notepaper', 282, 'sticky-note'],
  ['earphone', 208, 'earphones'],
  ['Head Phone', 126, 'earphones'],
  ['Watch', 43, 'smartwatch'],
  ['Tablet', 244, 'tablet'],
] as const)('%s(%i)를 %s로 찾는다', async ([, classId, name]) => {
  detect([{ classId, score: 0.9 }]);
  const text = deskTexts.find((candidate) => candidate.name === name)!;
  classify.mockReturnValue(createVectors([text.vector]));

  const objects = await vision.findDeskObjects(photo);

  expect(objects.map((object) => object.name)).toEqual([name]);
});

test('후보가 없으면 SigLIP2를 돌리지 않는다', async () => {
  detect([
    { classId: PHONE, score: 0.11 },
    { classId: LAPTOP, score: 0.9 },
  ]);

  expect(await vision.findDeskObjects(photo)).toEqual([]);
  expect(classify).not.toHaveBeenCalled();
});

test('후보가 많으면 점수가 높은 것부터 정한 수만큼만 다시 확인한다', async () => {
  detect(
    Array.from({ length: MAX_CANDIDATES + 5 }, (_, i) => ({
      classId: PHONE,
      score: 0.2 + i / 100,
    })),
  );
  classify.mockImplementation(({ pixel_values: { dims } }) =>
    createVectors(Array.from({ length: dims[0] }, () => phoneText)),
  );

  const objects = await vision.findDeskObjects(photo);

  expect(objects).toHaveLength(MAX_CANDIDATES);
  // 점수가 낮은 앞의 다섯 자리가 빠진다.
  const left = Math.min(...objects.map(({ box }) => box.x));
  expect(left).toBeCloseTo(5 / (MAX_CANDIDATES + 5) - 0.005);
});

test('두 모델 가운데 하나만 없어도 ModelUnavailableError로 알린다', async () => {
  models.delete(detectorModel);
  await expect(vision.findDeskObjects(photo)).rejects.toThrow(
    ModelUnavailableError,
  );
  await expect(vision.prepareObjectModels()).rejects.toThrow(
    ModelUnavailableError,
  );

  // 후보가 없는 사진이어도 알린다.
  detect([]);
  models.delete(classifierModel);
  await expect(vision.findDeskObjects(photo)).rejects.toThrow(
    ModelUnavailableError,
  );
  await expect(vision.prepareObjectModels()).rejects.toThrow(
    ModelUnavailableError,
  );
});

test('사진을 읽을 수 없으면 모델이 없어도 InvalidImageError로 알린다', async () => {
  models.clear();
  const broken = Buffer.from('사진이 아닌 내용');

  await expect(vision.findDeskObjects(broken)).rejects.toThrow(
    InvalidImageError,
  );
  await expect(vision.findPlacementParts(broken)).rejects.toThrow(
    InvalidImageError,
  );
});

test('배치에서는 D-FINE만으로 모니터와 상반신을 찾는다', async () => {
  models.delete(classifierModel);
  detect([
    { classId: LAPTOP, score: 0.7 },
    { classId: PERSON, score: 0.9 },
    { classId: PERSON, score: 0.5 },
    { classId: PHONE, score: 0.9 },
  ]);

  const parts = await vision.findPlacementParts(photo);

  expect(parts.map(({ name, score }) => [name, +score.toFixed(2)])).toEqual([
    ['person', 0.9],
    ['monitor', 0.7],
  ]);
  // 왼쪽 끝에 걸친 상자는 사진 안으로 자른다.
  expect(parts[1].box.x).toBe(0);
});
