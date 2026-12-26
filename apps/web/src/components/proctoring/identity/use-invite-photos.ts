import type { ProctoringPhotos } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { findPhotosByInvite } from './photo-api';

export type InvitePhotosState =
  | { readonly status: 'loading' | 'missing' | 'failed' }
  | { readonly status: 'ready'; readonly found: ProctoringPhotos };

/** 담당자가 볼, 지원자가 시작하기 전에 찍은 것 */
export function useInvitePhotos(inviteToken: string): InvitePhotosState {
  const [state, setState] = useState<InvitePhotosState>({ status: 'loading' });

  useEffect(() => {
    let isCurrent = true;
    findPhotosByInvite(inviteToken)
      .then((found): InvitePhotosState =>
        found ? { status: 'ready', found } : { status: 'missing' },
      )
      .catch((error: unknown): InvitePhotosState => {
        reportError(error);
        return { status: 'failed' };
      })
      .then((nextState) => {
        if (isCurrent) {
          setState(nextState);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [inviteToken]);

  return state;
}
