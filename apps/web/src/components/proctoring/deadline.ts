import { useSyncExternalStore } from 'react';

// 남은 시간은 풀이 화면이 잰다. 그 화면을 가렸을 때도 보여 줄 수 있도록 끝나는 시각만 여기에 둔다.

let deadline: number | null = null;
const listeners = new Set<() => void>();

/** 이 컴퓨터의 시계로 잰, 제한 시간이 끝나는 시각. 시간을 재는 화면을 나가면 null을 넣는다. */
export function setDeadline(next: number | null): void {
  deadline = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDeadline(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => deadline,
    () => null,
  );
}
