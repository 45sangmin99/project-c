import { randomUUID } from 'node:crypto';
import { spawn } from 'node-pty';
import { cli, cliOptions, environment } from './antigravity.mjs';
import { root } from './files.mjs';
import { failure } from './local-link.mjs';
import { sensitive } from './privacy.mjs';

export const shellUid = 11001;
const marker = '\x1b]777;';
const end = '\x07';
export class Terminals {
  constructor(emit, record, verify) {
    this.emit = emit;
    this.record = record;
    this.verify = verify;
    this.handles = new Map();
    this.tail = '';
    this.recent = '';
  }
  open(name) {
    if (this.handles.has(name)) return;
    const login = name === 'login';
    const shell = {
      cwd: root,
      uid: shellUid,
      gid: 12000,
      env: {
        ...environment('candidate', '/home/candidate'),
        PATH: '/home/candidate/.local/bin:/opt/python/bin:/usr/local/bin:/usr/bin:/bin',
        HISTFILE: '/dev/null',
      },
    };
    const pty = spawn(
      login ? cli.executable : '/bin/bash',
      login
        ? cli.login
        : ['--noprofile', '--rcfile', '/opt/desktop/workspace/bashrc', '-i'],
      {
        ...(login ? cliOptions : shell),
        name: 'xterm-256color',
        cols: 92,
        rows: 24,
      },
    );
    this.handles.set(name, pty);
    pty.onData((text) => {
      if (login) {
        // 이 PTY의 양방향 바이트는 UI로만 흐른다. 히스토리, 로그, 작업 폴더에 저장하지 않는다.
        this.emit({ type: 'terminal.output', terminal: name, text });
      } else this.output(text);
    });
    pty.onExit(({ exitCode }) => {
      if (this.handles.get(name) !== pty) return;
      this.handles.delete(name);
      if (!login) this.finish(exitCode);
      this.emit({ type: 'terminal.exit', terminal: name, exitCode });
      if (login)
        void this.verify().catch(() =>
          this.emit({ type: 'error', code: 'LOGIN_REQUIRED', retryable: true }),
        );
    });
    this.emit({ type: 'terminal.opened', terminal: name });
  }
  output(chunk) {
    this.tail += chunk;
    const deliver = (text) => {
      if (!text) return;
      this.emit({ type: 'terminal.output', terminal: 'bash', text });
      this.recent = (this.recent + text).slice(-32000);
      if (this.command && !this.command.secret) {
        this.command.output += text;
        const last = this.command.output.lastIndexOf('\n');
        if (last >= 0) {
          this.logOutput(this.command.output.slice(0, last + 1));
          this.command.output = this.command.output.slice(last + 1);
        }
      }
    };
    while (this.tail) {
      const i = this.tail.indexOf(marker);
      if (i === -1) {
        let keep = 0;
        for (let k = 1; k < marker.length; k++)
          if (this.tail.endsWith(marker.slice(0, k))) keep = k;
        deliver(this.tail.slice(0, this.tail.length - keep));
        this.tail = keep ? this.tail.slice(-keep) : '';
        return;
      }
      if (i > 0) {
        deliver(this.tail.slice(0, i));
        this.tail = this.tail.slice(i);
      }
      const j = this.tail.indexOf(end);
      if (j < 0 && this.tail.length < 131072) return;
      if (j < 0) {
        this.tail = '';
        return;
      }
      const [kind, value] = this.tail.slice(marker.length, j).split(';');
      this.tail = this.tail.slice(j + 1);
      if (kind === 'begin') {
        const text = Buffer.from(value ?? '', 'base64').toString();
        const key = 'bash/' + randomUUID();
        this.command = {
          start: Date.now(),
          key,
          secret: sensitive(text),
          output: '',
        };
        if (!this.command.secret)
          this.record({
            type: 'terminal.command',
            source: 'terminal',
            actor: 'USER',
            link: key,
            content: { text },
          });
      } else if (kind === 'end') this.finish(Number(value));
    }
  }
  logOutput(text) {
    if (!text || !this.command || this.command.secret || sensitive(text)) return;
    this.record({
      type: 'terminal.output',
      source: 'terminal',
      actor: 'USER',
      parent: this.command.key,
      content: { text },
    });
  }
  finish(exitCode) {
    if (!this.command) return;
    this.logOutput(this.command.output);
    if (!this.command.secret)
      this.record({
        type: 'terminal.exit',
        source: 'terminal',
        actor: 'USER',
        parent: this.command.key,
        content: { exitCode, durationMs: Date.now() - this.command.start },
      });
    this.command = null;
  }
  input(data) {
    const handle = this.handles.get(data.terminal);
    if (!handle) throw failure('TERMINAL');
    if (typeof data.text === 'string') handle.write(data.text);
    else handle.resize(data.cols, data.rows);
  }
  close(name) {
    const handle = this.handles.get(name);
    if (handle) handle.kill('SIGKILL');
  }
  state() {
    return {
      terminals: [...this.handles.keys()],
      shellTail: this.handles.has('bash') ? this.recent : '',
    };
  }
}
