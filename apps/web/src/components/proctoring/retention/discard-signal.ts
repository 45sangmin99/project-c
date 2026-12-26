const CHANNEL = 'project-c:proctoring:discard';

/**
 * 감독의 영상과 사진이 폐기된 것을 알면 부른다. 같은 화면의 다른 칸과 다른 탭이 다시 읽어,
 * 폐기한 사진을 계속 보여 주거나 서로 다르게 적지 않게 한다.
 */
export function announceDiscard(): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(null);
  channel.close();
}

/** 그만 들을 때 부를 함수를 돌려준다. */
export function onDiscard(listener: () => void): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.addEventListener('message', listener);
  return () => channel.close();
}
