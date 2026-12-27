import type { BrowserModel } from '@project-c/contracts';
import type { Detection } from './object-detector';

export interface CompareJob {
  readonly type: 'compare';
  readonly idCard: ImageBitmap;
  /** 같은 사람을 찍은 얼굴 사진들 */
  readonly faces: readonly ImageBitmap[];
}

/** 화면이 Worker에 시키는 일. 사진은 Worker로 옮기고, 일이 끝나면 Worker가 버린다. */
export type VisionJob =
  | { readonly type: 'prepare'; readonly models: readonly BrowserModel[] }
  | { readonly type: 'detect'; readonly image: ImageBitmap }
  | CompareJob;

export interface VisionRequest {
  readonly id: number;
  readonly job: VisionJob;
}

export type VisionResult =
  | { readonly type: 'prepare' }
  | { readonly type: 'detect'; readonly detections: readonly Detection[] }
  /** 신분증이나 모든 얼굴 사진에서 얼굴을 찾지 못하면 null이다. */
  | { readonly type: 'compare'; readonly similarity: number | null };

export type VisionReply =
  | {
      readonly id: number;
      readonly success: true;
      readonly result: VisionResult;
    }
  | { readonly id: number; readonly success: false; readonly message: string };
