'use client';

import { useCallback, useEffect, useState } from 'react';
import { readWorkspace, type Workspace } from './workspace';

const STORAGE_KEY = 'sphinx:company:trial:v1';

export function useWorkspace(remote?: Workspace) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (remote) {
      return;
    }
    function load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const next = readWorkspace(raw);
        if (!raw) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        }
        setWorkspace(next);
        setError('');
      } catch {
        setError(
          '저장된 평가를 읽을 수 없습니다. 브라우저의 저장 권한과 남은 공간을 확인해 주세요.',
        );
      }
    }
    load();
    function update(event: StorageEvent) {
      if (event.key === STORAGE_KEY) {
        load();
      }
    }
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [remote]);
  const save = useCallback(
    (change: (current: Workspace) => Workspace): boolean => {
      if (remote) {
        return false;
      }
      try {
        const next = change(readWorkspace(localStorage.getItem(STORAGE_KEY)));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setWorkspace(next);
        setError('');
        return true;
      } catch (cause) {
        setError(
          cause instanceof Error && cause.name === 'Error'
            ? cause.message
            : '저장하지 못했습니다. 브라우저의 저장 권한과 남은 공간을 확인해 주세요.',
        );
        return false;
      }
    },
    [remote],
  );
  return { workspace: remote ?? workspace, save, error };
}
