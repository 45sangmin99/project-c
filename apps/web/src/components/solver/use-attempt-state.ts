import { useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { loadValue, persist } from './attempt-store';

// Coalesce editor events. Explicit save, pause and submit always wait for
// preceding writes so that an older network response cannot undo a submission.
export function useAttemptState<T>(
  owner: string | null,
  key: string,
  schema: z.ZodType<T>,
  initial: T,
) {
  const [value, setValue] = useState(initial);
  const [isReady, setIsReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  const queue = useRef(Promise.resolve(true));
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef(false);

  useEffect(() => {
    let current = true;
    void loadValue(owner, key)
      .then((stored) => {
        if (!current) return;
        setValue(schema.parse(stored));
        setIsReady(true);
      })
      .catch(() => {
        if (!current) return;
        setHasError(true);
        if (!owner) setIsReady(true);
      });
    function warn(event: BeforeUnloadEvent) {
      if (pending.current) event.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => {
      current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [owner, key, schema]);

  function write(next: T): Promise<boolean> {
    window.clearTimeout(timer.current);
    pending.current = true;
    const task = owner
      ? queue.current.then(() => persist(owner, key, next))
      : persist(null, key, next);
    queue.current = task;
    void task.then((ok) => {
      if (queue.current === task) {
        pending.current = !ok;
        setHasError(!ok);
      }
    });
    return task;
  }

  function change(next: T) {
    setValue(next);
    if (!owner) {
      void write(next);
      return;
    }
    pending.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void write(next), 400);
  }

  async function save(next: T) {
    if (!(await write(next))) return false;
    setValue(next);
    return true;
  }

  return { value, change, save, isReady, hasError };
}
