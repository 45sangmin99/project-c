import { MAX_CHAT_IMAGE_LENGTH } from '@project-c/contracts';
import type { DraftImage } from './ade-context';

const MAX_SIDE = 1600;
const MAX_FILE = 20 * 1024 * 1024;

/**
 * 그림을 모델이 읽을 만큼만 남기고 줄인다. 대화가 이어지는 동안 요청마다 다시 보내지기 때문이다.
 * 다시 그리면서 사진에 든 위치 같은 정보도 빠진다.
 */
export async function shrinkImage(file: File): Promise<DraftImage> {
  if (!file.type.startsWith('image/') || file.size > MAX_FILE) {
    throw new Error('20MB보다 작은 이미지만 붙일 수 있습니다.');
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) {
    throw new Error('이 이미지는 열 수 없습니다.');
  }
  try {
    for (const side of [MAX_SIDE, 1100, 700]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        break;
      }
      // JPEG에는 투명한 자리가 없어 검게 나온다.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const [, data] = canvas.toDataURL('image/jpeg', 0.86).split(',');
      if (data && data.length <= MAX_CHAT_IMAGE_LENGTH) {
        return {
          id: crypto.randomUUID(),
          name: file.name || '붙여 넣은 이미지',
          mimeType: 'image/jpeg',
          data,
        };
      }
    }
    throw new Error('이미지를 줄이지 못했습니다.');
  } finally {
    bitmap.close();
  }
}
