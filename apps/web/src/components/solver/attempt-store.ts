import { notePractice } from './practice-activity';
import { z } from 'zod';

export async function loadValue(
  owner: string | null,
  key: string,
): Promise<unknown> {
  if (!owner) {
    const value = localStorage.getItem(key);
    return value === null ? null : JSON.parse(value);
  }
  const params = new URLSearchParams({ owner, key });
  const res = await fetch('/api/attempt?' + params, { cache: 'no-store' });
  if (!res.ok) throw new Error('Attempt unavailable');
  return z.object({ value: z.unknown() }).parse(await res.json()).value;
}

export async function persist(
  owner: string | null,
  key: string,
  value: unknown,
  expectedSubmittedAt?: number,
): Promise<boolean> {
  try {
    if (!owner) {
      localStorage.setItem(key, JSON.stringify(value));
      notePractice(owner, key);
      return true;
    }
    const res = await fetch('/api/attempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner, key, value, expectedSubmittedAt }),
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 204) notePractice(owner, key);
    return res.status === 204;
  } catch {
    return false;
  }
}
