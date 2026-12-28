/** 모델 파일을 받지 못했다. */
export class ModelUnavailableError extends Error {
  override readonly name = 'ModelUnavailableError';
}
