/** Chrome과 Edge에만 있어 TypeScript의 DOM 타입에 없다. */
interface KeyboardNavigator extends Navigator {
  readonly keyboard?: { lock(keys: readonly string[]): Promise<void> };
}

export function isFullscreen(): boolean {
  return document.fullscreenElement !== null;
}

/** 버튼을 누른 직후에만 된다. 전체 화면이 되지 않으면 false를 돌려준다. */
export async function enterFullscreen(): Promise<boolean> {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch (error) {
    reportError(error);
    return false;
  }
  // 대화상자를 닫거나 AI 도구를 멈추려고 누른 Esc에 전체 화면이 풀리지 않게 한다. 길게 누르면 풀린다.
  const { keyboard }: KeyboardNavigator = navigator;
  keyboard?.lock(['Escape']).catch(reportError);
  return true;
}

export async function leaveFullscreen(): Promise<void> {
  if (isFullscreen()) {
    await document.exitFullscreen();
  }
}
