const listeners = new Set<() => void>();

/**
 * 감독 기록에서 영상과 사진을 폐기하면 부른다. 같은 화면의 본인 확인과 책상 칸이 다시 읽어, 폐기한 사진을 계속 보여 주지 않게 한다.
 */
export function announceDiscard(): void {
  listeners.forEach((listener) => listener());
}

/** 그만 들을 때 부를 함수를 돌려준다. */
export function onDiscard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
