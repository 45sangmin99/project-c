import { chmod, chown, mkdir, writeFile } from 'node:fs/promises';

const config = '/home/agent/.gemini/config';
const command = [
  '/usr/bin/env -i /usr/local/bin/node --permission',
  '--allow-fs-read=/opt/desktop/workspace/hook-client.mjs',
  '--allow-fs-read=/opt/desktop/workspace/hook-signal.mjs',
  '/opt/desktop/workspace/hook-client.mjs',
].join(' ');
const hooks = [{ type: 'command', command, timeout: 4 }];
const tools = [{ matcher: '.*', hooks }];
const data = {
  'sphinx-practice': { PreToolUse: tools, PostToolUse: tools, Stop: hooks },
};
const settings = '/home/agent/.gemini/antigravity-cli';
// CLI는 자기 저장소에만 쓸 수 있다. 전역 Hook은 root가 설치하고 소유한다.
await mkdir(config, { recursive: true, mode: 0o755 });
await chown('/home/agent/.gemini', 0, 12000);
await chmod('/home/agent/.gemini', 0o1770);
await writeFile(config + '/hooks.json', JSON.stringify(data), { mode: 0o444 });
await mkdir(settings, { mode: 0o700 });
await chown(settings, 11000, 12000);
const deny = ['/home/agent', '/proc', '/run/sphinx-agent', '/run/sphinx', '/workspace/.agents']
  .flatMap((path) => ['read_file(' + path + ')', 'write_file(' + path + ')']);
const policy = {
  enableTerminalSandbox: true,
  permissions: { deny: [...deny, 'unsandboxed(*)'] },
};
await writeFile(settings + '/settings.json', JSON.stringify(policy), { mode: 0o600 });
await chown(settings + '/settings.json', 11000, 12000);
