let lock: WakeLockSentinel | null = null;

/**
 * 화면이 저절로 꺼지지 않게 한다. 다른 앱으로 넘어가면 브라우저가 풀므로 돌아올 때마다 부른다.
 * 지원하지 않거나 배터리가 부족해 거절되면 false를 돌려준다. 켜 둔 뒤에 풀리면 onReleased를 부른다.
 */
export async function keepScreenOn(onReleased: () => void): Promise<boolean> {
  if (!('wakeLock' in navigator)) {
    return false;
  }
  if (lock && !lock.released) {
    return true;
  }
  try {
    const acquired = await navigator.wakeLock.request('screen');
    lock = acquired;
    acquired.addEventListener('release', () => {
      if (lock === acquired) {
        onReleased();
      }
    });
    return true;
  } catch {
    return false;
  }
}

export async function letScreenTurnOff(): Promise<void> {
  const held = lock;
  lock = null;
  await held?.release();
}
