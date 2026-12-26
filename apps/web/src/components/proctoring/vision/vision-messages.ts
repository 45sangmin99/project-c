import type { PhoneModel } from '@project-c/contracts';
import type { Detection } from './object-detector';

/** 화면이 Worker에 시키는 일. 사진은 Worker로 옮기고, 일이 끝나면 Worker가 버린다. */
export type VisionJob =
  | { readonly type: 'prepare'; readonly models: readonly PhoneModel[] }
  | { readonly type: 'detect'; readonly image: ImageBitmap }
  | {
      readonly type: 'compare';
      readonly images: readonly [ImageBitmap, ImageBitmap];
    };

export interface VisionRequest {
  readonly id: number;
  readonly job: VisionJob;
}

export type VisionResult =
  | { readonly type: 'prepare' }
  | { readonly type: 'detect'; readonly detections: readonly Detection[] }
  /** 한쪽에서라도 얼굴을 찾지 못하면 null이다. */
  | { readonly type: 'compare'; readonly similarity: number | null };

export type VisionReply =
  | {
      readonly id: number;
      readonly success: true;
      readonly result: VisionResult;
    }
  | { readonly id: number; readonly success: false; readonly message: string };
