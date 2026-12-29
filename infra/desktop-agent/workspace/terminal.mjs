import { randomUUID } from 'node:crypto';
import { spawn } from 'node-pty';
import { root } from './files.mjs';
import { failure } from './local-link.mjs';
import { sensitive } from './privacy.mjs';

function environment(name, home) {
  const proxy = process.env.WORKSPACE_OUTBOUND_PROXY;
  return {
    ...(proxy
      ? {
          HTTPS_PROXY: proxy,
          HTTP_PROXY: proxy,
          https_proxy: proxy,
          http_proxy: proxy,
          NO_PROXY: 'localhost,127.0.0.1',
          no_proxy: 'localhost,127.0.0.1',
        }
      : {}),
    HOME: home,
    USER: name,
    LOGNAME: name,
    TERM: 'xterm-256color',
    LANG: 'C.UTF-8',
    VIRTUAL_ENV: '/opt/python',
    NPM_CONFIG_PREFIX: home + '/.local',
    PYTHONUNBUFFERED: '1',
  };
}
export const shellUid = 11001;
const marker = '\x1b]777;';
const end = '\x07';
export class Terminals {
  constructor(emit, record) {
    this.emit = emit;
    this.record = record;

    this.handles = new Map();
    this.tail = '';
    this.recent = '';
  }
  open(name) {
    if (this.handles.has(name)) return;
    if (name !== 'bash') throw failure('INPUT');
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
      '/bin/bash',
      ['--noprofile', '--rcfile', '/opt/desktop/workspace/bashrc', '-i'],
      {
        ...shell,
        name: 'xterm-256color',
        cols: 92,
        rows: 24,
      },
    );
    this.handles.set(name, pty);
    pty.onData((text) => {
      this.output(text);
    });
    pty.onExit(({ exitCode }) => {
      if (this.handles.get(name) !== pty) return;
      this.handles.delete(name);
      this.finish(exitCode);
      this.emit({ type: 'terminal.exit', terminal: name, exitCode });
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
    if (!text || !this.command || this.command.secret || sensitive(text))
      return;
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
