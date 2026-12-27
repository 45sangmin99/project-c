export const PROVIDERS = ['codex', 'claude', 'antigravity'];
export const SOCKET = '/run/sphinx/pty.sock';
export const MAX_FRAME = 64 * 1024;
export const MAX_BUFFER = 1024 * 1024;
export const WORKSPACE = '/workspace';
export const HOME = '/home/node';

export function hasFields(value, names) {
  return (
    value !== null &&
    typeof value === 'object' &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

export function isSize({ cols, rows }) {
  return (
    Number.isInteger(cols) &&
    cols >= 1 &&
    cols <= 512 &&
    Number.isInteger(rows) &&
    rows >= 1 &&
    rows <= 256
  );
}

export function isSession({ provider, mode, problem }) {
  return (
    PROVIDERS.includes(provider) &&
    typeof problem === 'string' &&
    (mode === 'chat'
      ? /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          problem,
        )
      : (mode === 'login' || mode === 'logout') && problem === 'account')
  );
}

export function isEvent(frame) {
  if (hasFields(frame, ['type', 'data']) && frame.type === 'input') {
    return typeof frame.data === 'string' && frame.data.length > 0;
  }
  return (
    hasFields(frame, ['type', 'cols', 'rows']) &&
    frame.type === 'resize' &&
    isSize(frame)
  );
}
