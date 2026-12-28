import { useSyncExternalStore } from 'react';
const COMPACT = '(width < 701px), (height < 540px)';
function observeLayout(update: () => void) {
  const query = matchMedia(COMPACT);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

export function useCompact(): boolean {
  return useSyncExternalStore(
    observeLayout,
    () => matchMedia(COMPACT).matches,
    () => false,
  );
}
