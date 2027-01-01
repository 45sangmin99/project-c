import type { Coach } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { fetchCoach } from '@/components/assistant/api';

/** 풀이 상태가 바뀔 때마다 코치의 목표를 다시 받는다. 아직 못 받았거나 평가받은 제출이 없으면 null이다. */
export function useCoach(situation: string | undefined): Coach | null {
  const [coach, setCoach] = useState<Coach | null>(null);

  useEffect(() => {
    if (situation === undefined) {
      return;
    }
    const request = new AbortController();
    fetchCoach(request.signal)
      .then(setCoach)
      .catch(() => {
        // 코치가 없어도 홈의 나머지는 그대로 쓸 수 있다.
        if (!request.signal.aborted) {
          setCoach(null);
        }
      });
    return () => request.abort();
  }, [situation]);

  return coach;
}
