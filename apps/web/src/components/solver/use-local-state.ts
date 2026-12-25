import { useEffect, useState } from 'react';
import type { z } from 'zod';

// 저장소를 사용할 수 없어도 현재 탭에서 풀이를 계속할 수 있다.
export function useLocalState<T>(
  key: string,
  schema: z.ZodType<T>,
  initial: T,
) {
  const [value, setValue] = useState(initial);
  const [isReady, setIsReady] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) setValue(schema.parse(JSON.parse(stored)));
    } catch {
      setHasError(true);
    }
    setIsReady(true);
  }, [key, schema]);

  function save(next: T) {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setHasError(false);
    } catch {
      setHasError(true);
    }
  }
  return { value, setValue: save, isReady, hasError };
}
