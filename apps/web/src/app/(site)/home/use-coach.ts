import type { Coach } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { fetchCoach } from '@/components/assistant/api';

type State =
  | { readonly status: 'loading' | 'failed' }
  | { readonly status: 'ready'; readonly coach: Coach | null };

/** 풀이 상태가 바뀔 때마다 코치의 목표를 다시 받는다. 로그인하지 않았으면 null이다. */
export function useCoach(
  owner: string | null,
  situation: string | null,
): State | null {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    if (!owner || situation === null) {
      return;
    }
    const request = new AbortController();
    fetchCoach(request.signal)
      .then((coach) => setState({ status: 'ready', coach }))
      .catch(() => {
        if (!request.signal.aborted) {
          setState({ status: 'failed' });
        }
      });
    return () => request.abort();
  }, [owner, situation]);

  return owner ? state : null;
}
