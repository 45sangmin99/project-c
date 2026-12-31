export const hookCommand = [
  '/usr/bin/env -i /usr/local/bin/node --permission',
  '--allow-fs-read=/opt/desktop/workspace/hook-client.mjs',
  '--allow-fs-read=/opt/desktop/workspace/hook-signal.mjs',
  '--allow-fs-read=/opt/desktop/workspace/privacy.mjs',
  '/opt/desktop/workspace/hook-client.mjs',
].join(' ');
