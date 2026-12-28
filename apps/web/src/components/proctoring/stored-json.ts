import type { z } from 'zod';

/** 저장한 값이 없거나, 망가졌거나, 브라우저가 저장소를 막았으면 null을 돌려준다. */
export function readStored<T>(
  storageName: 'localStorage' | 'sessionStorage',
  key: string,
  schema: z.ZodType<T>,
): T | null {
  try {
    const text = globalThis[storageName].getItem(key);
    return text === null ? null : schema.parse(JSON.parse(text));
  } catch (error) {
    reportError(error);
    return null;
  }
}

/** 적지 못해도 지금 연 화면에서는 이어 간다. 새로고침하면 이어 가지 못한다. */
export function writeStored(
  storageName: 'localStorage' | 'sessionStorage',
  key: string,
  value: unknown,
): void {
  try {
    globalThis[storageName].setItem(key, JSON.stringify(value));
  } catch (error) {
    reportError(error);
  }
}

export function removeStored(
  storageName: 'localStorage' | 'sessionStorage',
  key: string,
): void {
  try {
    globalThis[storageName].removeItem(key);
  } catch (error) {
    reportError(error);
  }
}
