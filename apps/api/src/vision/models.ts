import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHONE_MODELS, type PhoneModel } from '@project-c/contracts';
import type { RemoteFile } from './model-files.js';

// 다른 버전으로 바꿀 때는 커밋과 packages/contracts/src/phone-models.ts의 SHA-256을 함께 바꾼다.

/** 작업 폴더가 여러 개면 MODELS_DIR로 한곳에 모은다. 기본값은 git이 무시한다. */
const MODELS_FOLDER =
  process.env.MODELS_DIR ??
  fileURLToPath(new URL('../../.local/models', import.meta.url));

/** 얼굴을 찾는 OpenCV YuNet. MIT. 서버는 웹캠 영상의 얼굴 수를 셀 때, 휴대폰은 비교할 얼굴을 찾을 때 쓴다. */
export const faceModel = describeFile({
  repository: 'opencv/face_detection_yunet',
  commit: '3cc26e7f1014a5ee5d74a42acee58bafc9d0a310',
  file: 'face_detection_yunet_2023mar.onnx',
  sha256: PHONE_MODELS.faceDetector,
});

/** 휴대폰의 브라우저가 받아 가는 파일. 서버에서는 faceDetector만 돌린다. */
export const phoneModelFiles: Readonly<Record<PhoneModel, RemoteFile>> = {
  faceDetector: faceModel,
  /** OpenCV SFace. Apache-2.0 */
  faceRecognizer: describeFile({
    repository: 'opencv/face_recognition_sface',
    commit: '3d7082438a6e4551e840c9b2bb60b71e8da4b524',
    file: 'face_recognition_sface_2021dec.onnx',
    sha256: PHONE_MODELS.faceRecognizer,
  }),
  /** D-FINE 소를 ONNX로 바꾼 것. 원본은 Apache-2.0이고, 학습에 쓴 Objects365의 이용 조건은 따로 있다. */
  objectDetector: describeFile({
    repository: 'onnx-community/dfine_s_obj365-ONNX',
    commit: 'a61e4cdfe4f9d3188a305d91e37dbf38688ffbb8',
    file: 'onnx/model_fp16.onnx',
    sha256: PHONE_MODELS.objectDetector,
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
