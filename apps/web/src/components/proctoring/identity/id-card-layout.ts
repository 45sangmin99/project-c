export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

export type IdCardKind = 'resident' | 'driver';

export interface Mask {
  /** 이 자리에 있는 정보. 찍을 때 화면에 적는다. */
  readonly label: string;
  /** 카드의 가로와 세로를 1로 본 위치 */
  readonly area: Rect;
}

export interface IdCardLayout {
  readonly name: string;
  /** 가려야 하는 정보. 응시자가 하나씩 확인한다. */
  readonly hidden: readonly string[];
  readonly masks: readonly Mask[];
  /** 사진의 자리. 찍을 때 맞추기 쉽게 보여 준다. */
  readonly portrait: Rect;
}

/** 두 신분증에서 모두 가리는 정보와 운전면허증에서 더 가리는 정보 */
export const HIDDEN_ON_ALL = [
  '주민등록번호 뒷부분',
  '주소',
  '발급일',
  '발급기관',
];
export const HIDDEN_ON_DRIVER = ['면허번호', '암호일련번호'];

/** 두 신분증 모두 가로 86mm, 세로 54mm다. */
export const CARD_RATIO = 86 / 54;
/** 화면에서 틀이 차지하는 비율. 나머지는 카드를 맞출 때 쓰는 여백이다. */
const FRAME_SCALE = 0.92;

/**
 * 가릴 자리는 공개된 견본에서 쟀다.
 * - 주민등록증: 행정안전부가 공개한 2019년까지의 견본과 2020년부터의 견본
 * - 운전면허증: 경찰청이 공개한 영문 운전면허증 견본, 도로교통법 시행규칙 별지 제55호의2서식
 * 카드가 틀에서 상하좌우로 5%씩 벗어나도 가려지게 글자보다 넓게 잡는다. 이름과 얼굴은 남긴다.
 * 운전면허증은 줄 사이가 좁아 이름의 위쪽 일부와 생년월일의 아래쪽이 함께 가려진다.
 */
export const ID_CARD_LAYOUTS: Readonly<Record<IdCardKind, IdCardLayout>> = {
  resident: {
    name: '주민등록증',
    hidden: HIDDEN_ON_ALL,
    masks: [
      {
        label: '주민등록번호 뒷부분',
        area: { x: 0.25, y: 0.335, width: 0.365, height: 0.175 },
      },
      { label: '주소', area: { x: 0, y: 0.46, width: 0.615, height: 0.33 } },
      {
        label: '발급일, 발급기관',
        area: { x: 0, y: 0.655, width: 1, height: 0.345 },
      },
    ],
    portrait: { x: 0.615, y: 0.055, width: 0.35, height: 0.65 },
  },
  driver: {
    name: '운전면허증',
    hidden: [...HIDDEN_ON_ALL, ...HIDDEN_ON_DRIVER],
    masks: [
      {
        label: '면허번호',
        area: { x: 0.12, y: 0.12, width: 0.88, height: 0.1735 },
      },
      {
        label: '주민등록번호 뒷부분',
        area: { x: 0.494, y: 0.291, width: 0.506, height: 0.164 },
      },
      {
        label: '주소, 암호일련번호',
        area: { x: 0.335, y: 0.365, width: 0.665, height: 0.535 },
      },
      {
        label: '발급일, 발급기관',
        area: { x: 0, y: 0.86, width: 1, height: 0.14 },
      },
    ],
    portrait: { x: 0.04, y: 0.26, width: 0.33, height: 0.65 },
  },
};

/** 카메라 화면의 한가운데에 카드의 틀을 놓는다. 세워 들어도 눕혀 들어도 화면 안에 들어온다. */
export function findCardFrame(camera: Size): Rect {
  const width =
    Math.min(camera.width, camera.height * CARD_RATIO) * FRAME_SCALE;
  const height = width / CARD_RATIO;
  return {
    x: (camera.width - width) / 2,
    y: (camera.height - height) / 2,
    width,
    height,
  };
}

/**
 * 자동으로 읽을 때 틀의 사방에 두는 여백. 카드 너비에 대한 비율이다. 카드의 네 변을 찾으려면 변의 바깥쪽도
 * 보여야 하고, 카드가 틀에서 이만큼까지 벗어날 수 있다.
 */
export const READING_MARGIN = 0.12;

/** 카메라 화면의 한가운데에서, 자동으로 읽을 자리와 그 안에 그릴 카드의 틀 */
export function findReadingArea(camera: Size): {
  readonly area: Rect;
  readonly frame: Rect;
} {
  const cardWidth = Math.min(
    camera.width / (1 + 2 * READING_MARGIN),
    camera.height / (1 / CARD_RATIO + 2 * READING_MARGIN),
  );
  const margin = cardWidth * READING_MARGIN;
  const frame = {
    x: (camera.width - cardWidth) / 2,
    y: (camera.height - cardWidth / CARD_RATIO) / 2,
    width: cardWidth,
    height: cardWidth / CARD_RATIO,
  };
  return {
    frame,
    area: {
      x: frame.x - margin,
      y: frame.y - margin,
      width: frame.width + 2 * margin,
      height: frame.height + 2 * margin,
    },
  };
}

/** 한 번 넓힐 때 사방으로 늘리는 길이. 카드의 가로와 세로에 대한 비율이다. */
const WIDEN_STEP = 0.03;
/** 더 넓히면 얼굴까지 가려 비교할 수 없다. */
export const MAX_WIDENING = 3;

/**
 * 가릴 자리를 이미지의 픽셀로 바꾼다. 가장자리의 픽셀까지 칠하도록 바깥쪽으로 맞춘다.
 * widening은 응시자가 자리를 넓힌 횟수다.
 */
export function findMaskedPixels(
  kind: IdCardKind,
  image: Size,
  widening = 0,
): Rect[] {
  const extra = widening * WIDEN_STEP;
  return ID_CARD_LAYOUTS[kind].masks.map(({ area }) => {
    const right = Math.min(1, area.x + area.width + extra);
    const bottom = Math.min(1, area.y + area.height + extra);
    const x = Math.floor(Math.max(0, area.x - extra) * image.width);
    const y = Math.floor(Math.max(0, area.y - extra) * image.height);
    return {
      x,
      y,
      width: Math.ceil(right * image.width) - x,
      height: Math.ceil(bottom * image.height) - y,
    };
  });
}
