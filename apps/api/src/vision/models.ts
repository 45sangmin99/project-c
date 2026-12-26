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

const OWLV2 = {
  repository: 'Xenova/owlv2-base-patch16-ensemble',
  commit: '3e255bc9bf304b3358a8c1945c0a9514eefe7f10',
};

/** Google OWLv2를 ONNX로 바꾼 것. 원본은 Apache-2.0. 614MB */
export const objectModel = describeFile({
  ...OWLV2,
  file: 'onnx/model.onnx',
  sha256: 'a58f0efe148481660a0b1e4843b59cf7af52c8d2965afb6abc98a252c63552d2',
});
export const objectTokenizer = describeFile({
  ...OWLV2,
  file: 'tokenizer.json',
  sha256: 'bbce3185c27ac4daf41ea2dfc864785bdcd1a42815e7646324af20edd671a578',
});
export const objectTokenizerConfig = describeFile({
  ...OWLV2,
  file: 'tokenizer_config.json',
  sha256: '58138a2dd14f51a9b4ad5f01ce7d55e8c60a62579b3d09d828374308e6c79285',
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
