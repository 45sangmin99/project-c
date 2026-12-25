'use client';
import { useEffect } from 'react';

import { TASKS, pathFor } from './catalog';
export function LegacySolveRoute() {
  useEffect(() => {
    function openWorkspace() {
      const legacyId = location.hash.match(/^#\/solve\/(\d+)\/?$/)?.[1];
      // The original desktop preview was bookmarked as solve/1012.
      const id = legacyId === '1012' ? '1024' : legacyId;
      const task = TASKS.find((task) => task.id === id);
      if (task) {
        location.replace(pathFor(task));
      }
    }
    openWorkspace();
    window.addEventListener('hashchange', openWorkspace);
    return () => window.removeEventListener('hashchange', openWorkspace);
  }, []);
  return null;
}
