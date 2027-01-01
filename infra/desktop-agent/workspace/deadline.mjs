import { failure } from './local-link.mjs';

export function deadlineFor({ deadlineAt }) {
  if (typeof deadlineAt !== 'string') throw failure('STATE');
  const time = Date.parse(deadlineAt);
  if (!Number.isFinite(time)) throw failure('STATE');
  return time;
}
