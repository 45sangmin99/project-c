// 공식 대화형 CLI만 사용한다. 상태 명령의 출력과 인증 파일은 읽지 않는다.
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { failure } from './local-link.mjs';

export const nativePrograms = {
  codex: {
    executable: '/opt/cli/bin/codex',
    login: ['login', '--device-auth'],
    status: ['login', 'status'],
    logout: ['logout'],
    settings: '/etc/codex/hooks.json',
    model: 'gpt-6.2-sol',
    args: ['--sandbox', 'workspace-write'],
  },
  claude: {
    executable: '/opt/cli/bin/claude',
    login: ['auth', 'login'],
    status: ['auth', 'status'],
    logout: ['auth', 'logout'],
    settings: '/etc/claude-code/managed-settings.json',
    model: 'claude-sonnet-5-6',
    args: [],
  },
};

// 바이너리와 시스템 Hook을 모두 갖춘 이미지만 개인 CLI를 광고한다.
export async function nativeProviders() {
  const available = [];
  for (const [provider, program] of Object.entries(nativePrograms)) {
    try {
      await access(program.executable, constants.X_OK);
      await access(program.settings, constants.R_OK);
      available.push(provider);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return available;
}

export class NativeCli {
  constructor(program) {
    this.program = program;
    this.models = [program.model];
  }
  select(model) {
    if (model !== this.program.model) throw failure('MODEL');
    this.fixed = model;
  }
  sync() {
    return {
      models: this.models, model: this.fixed, active: null, partial: '',
      messages: [], permissions: [], progress: [], interrupted: false,
    };
  }
}
