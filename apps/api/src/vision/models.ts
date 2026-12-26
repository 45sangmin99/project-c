import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RemoteFile } from './model-files.js';

// 다른 버전으로 바꿀 때는 커밋과 SHA-256을 함께 바꾼다.

/** 작업 폴더가 여러 개면 MODELS_DIR로 한곳에 모은다. 기본값은 git이 무시한다. */
const MODELS_FOLDER =
  process.env.MODELS_DIR ??
  fileURLToPath(new URL('../../.local/models', import.meta.url));

/** OpenCV YuNet. MIT */
export const faceModel = describeFile({
  repository: 'opencv/face_detection_yunet',
  commit: '3cc26e7f1014a5ee5d74a42acee58bafc9d0a310',
  file: 'face_detection_yunet_2023mar.onnx',
  sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
});

/**
 * 물건의 자리를 찾는 D-FINE 소를 ONNX로 바꾼 것. 42MB. 원본은 Apache-2.0이고, 학습에 쓴 Objects365의
 * 이용 조건은 따로 있다.
 */
export const detectorModel = describeFile({
  repository: 'onnx-community/dfine_s_obj365-ONNX',
  commit: 'a61e4cdfe4f9d3188a305d91e37dbf38688ffbb8',
  file: 'onnx/model.onnx',
  sha256: '372feaa33ac6ba67d7df8589628f6abc395b3c6981c4edc70dfcfe2949751120',
});

/** 찾은 자리를 다시 확인하는 Google SigLIP2의 이미지 부분을 int8로 줄인 것. Apache-2.0. 95MB */
export const classifierModel = describeFile({
  repository: 'onnx-community/siglip2-base-patch16-224-ONNX',
  commit: 'dedd1e35000301332db9d8d769b3c0f9d5af72ad',
  file: 'onnx/vision_model_int8.onnx',
  sha256: '0dd31785a2713f1113ef2272472165c69d580473dae38d7b47568ac587795e70',
});

interface HuggingFaceFile {
  readonly repository: string;
  readonly commit: string;
  readonly file: string;
  readonly sha256: string;
}

function describeFile({
  repository,
  commit,
  file,
  sha256,
}: HuggingFaceFile): RemoteFile {
  return {
    url: `https://huggingface.co/${repository}/resolve/${commit}/${file}`,
    sha256,
    path: join(MODELS_FOLDER, repository, commit, file),
  };
}
