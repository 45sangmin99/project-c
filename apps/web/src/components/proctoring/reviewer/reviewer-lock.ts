const listeners = new Set<() => void>();

/** 담당자용 요청이 401로 거절되면 부른다. 보고 있는 동안 로그인이 만료되면 비밀번호를 다시 묻게 한다. */
export function announceLocked(): void {
  listeners.forEach((listener) => listener());
}

/** 그만 들을 때 부를 함수를 돌려준다. */
export function onLocked(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
