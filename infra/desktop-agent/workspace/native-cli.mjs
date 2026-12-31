// 공식 대화형 CLI만 사용한다. 상태 명령의 출력과 인증 파일은 읽지 않는다.
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { redactText } from './privacy.mjs';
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
  #sent = new Set();
  constructor(program) {
    this.program = program;
    this.models = [program.model];
  }
  select(model) {
    if (model !== this.program.model) throw failure('MODEL');
    this.fixed = model;
  }
  prompt(id, input, terminals) {
    if (this.#sent.has(id)) return;
    if (!this.fixed) throw failure('MODEL');
    if (terminals.agentBusy) throw failure('BUSY');
    const text = redactText(input);
    if (!text?.trim() || /[\u001b\u009b]/.test(text)) throw failure('SENSITIVE');
    // 입력칸에서 제출한 한 건만 전달한다. 제어문자 삽입, 대화 저장, 재연결 시 재전송을 하지 않는다.
    const paste = '\x1b[200~' + text.replace(/\r\n?/g,'\n') + '\x1b[201~\r';
    terminals.input({ terminal: 'agent', text: paste });
    this.#sent.add(id);
  }
  sync() {
    return {
      models: this.models, model: this.fixed, active: null, partial: '',
      messages: [], permissions: [], progress: [], interrupted: false,
    };
  }
}
