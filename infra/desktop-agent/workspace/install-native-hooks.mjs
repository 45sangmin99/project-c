import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { nativePrograms } from './native-cli.mjs';
import { hookCommand } from './hook-command.mjs';

// 로그인 정보·작업 파일이 없는 이미지 빌드 시점에만 설치한다.
for (const [provider, { settings, model }] of Object.entries(nativePrograms)) {
  const command = hookCommand + ' ' + provider + ' ' + model;
  const group = [{ hooks: [{ type: 'command', command, timeout: 4 }] }];
  const hooks = {
    UserPromptSubmit: group,
    PreToolUse: group,
    PostToolUse: group,
    Stop: group,
  };
  const config = { hooks };
  if (provider === 'codex') hooks.Interrupt = group;
  if (provider === 'claude') {
    hooks.StopFailure = group;
    hooks.PostToolUseFailure = group;
    Object.assign(config, {
      model, availableModels: [model], enforceAvailableModels: true,
      allowManagedHooksOnly: true,
      permissions: {
        deny: ['/home/agent', '/proc', '/run/sphinx', '/run/sphinx-agent']
          .flatMap((path) => ['Read(/' + path + '/**)', 'Edit(/' + path + '/**)']),
      },
    });
  }
  await mkdir(dirname(settings), { recursive: true, mode: 0o755 });
  await writeFile(settings, JSON.stringify(config), { mode: 0o444 });
}
