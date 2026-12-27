import type { BrowserModel } from '@project-c/contracts';
import type { CardOutline } from './card-outline';
import type { CardReading } from './id-card-reader';
import type { Detection } from './object-detector';

export interface CompareJob {
  readonly type: 'compare';
  readonly idCard: ImageBitmap;
  readonly face: ImageBitmap;
}

/** 화면이 Worker에 시키는 일. 사진은 Worker로 옮기고, 일이 끝나면 Worker가 버린다. */
export type VisionJob =
  | { readonly type: 'prepare'; readonly models: readonly BrowserModel[] }
  | { readonly type: 'detect'; readonly image: ImageBitmap }
  | {
      readonly type: 'read-card';
      /** 카메라 화면에서 카드의 틀과 그 둘레 */
      readonly area: ImageBitmap;
      readonly previous: CardOutline | null;
    }
  | CompareJob;

export interface VisionRequest {
  readonly id: number;
  readonly job: VisionJob;
}

export type VisionResult =
  | { readonly type: 'prepare' }
  | { readonly type: 'detect'; readonly detections: readonly Detection[] }
  | { readonly type: 'read-card'; readonly reading: CardReading }
  /** 신분증이나 얼굴 사진에서 얼굴을 찾지 못하면 null이다. */
  | { readonly type: 'compare'; readonly similarity: number | null };

export type VisionReply =
  | {
      readonly id: number;
      readonly success: true;
      readonly result: VisionResult;
    }
  | { readonly id: number; readonly success: false; readonly message: string };
