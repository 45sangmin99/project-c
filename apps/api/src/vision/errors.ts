/** 사진이 깨졌거나 JPEG가 아니다. 다시 찍어야 한다. */
export class InvalidImageError extends Error {
  override readonly name = 'InvalidImageError';
}

/** 앞선 사진이 많아 받지 않았다. 잠시 뒤에 다시 부르면 된다. */
export class VisionBusyError extends Error {
  override readonly name = 'VisionBusyError';
}

/** 모델을 받거나 돌리지 못했다. 사진을 바꿔도 소용없다. */
export class ModelUnavailableError extends Error {
  override readonly name = 'ModelUnavailableError';
}
