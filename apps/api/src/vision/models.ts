import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSER_MODELS, type BrowserModel } from '@project-c/contracts';
import type { RemoteFile } from './model-files.js';

// 다른 버전으로 바꿀 때는 커밋과 packages/contracts/src/browser-models.ts의 SHA-256을 함께 바꾼다.

/** 작업 폴더가 여러 개면 MODELS_DIR로 한곳에 모은다. 기본값은 git이 무시한다. */
const MODELS_FOLDER =
  process.env.MODELS_DIR ??
  fileURLToPath(new URL('../../.local/models', import.meta.url));

/** 응시자의 휴대폰과 컴퓨터의 브라우저가 받아 가는 파일 */
export const browserModelFiles: Readonly<Record<BrowserModel, RemoteFile>> = {
  /** OpenCV YuNet. MIT */
  faceDetector: describeFile({
    repository: 'opencv/face_detection_yunet',
    commit: '3cc26e7f1014a5ee5d74a42acee58bafc9d0a310',
    file: 'face_detection_yunet_2023mar.onnx',
    sha256: BROWSER_MODELS.faceDetector,
  }),
  /** OpenCV SFace. Apache-2.0 */
  faceRecognizer: describeFile({
    repository: 'opencv/face_recognition_sface',
    commit: '3d7082438a6e4551e840c9b2bb60b71e8da4b524',
    file: 'face_recognition_sface_2021dec_int8.onnx',
    sha256: BROWSER_MODELS.faceRecognizer,
  }),
  /** D-FINE 소를 ONNX로 바꾼 것. 원본은 Apache-2.0이고, 학습에 쓴 Objects365의 이용 조건은 따로 있다. */
  objectDetector: describeFile({
    repository: 'onnx-community/dfine_s_obj365-ONNX',
    commit: 'a61e4cdfe4f9d3188a305d91e37dbf38688ffbb8',
    file: 'onnx/model_uint8.onnx',
    sha256: BROWSER_MODELS.objectDetector,
  }),
};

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
