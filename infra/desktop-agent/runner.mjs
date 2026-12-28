import { lstatSync, readdirSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  hasFields,
  HOME,
  isEvent,
  isSession,
  isSize,
  MAX_BUFFER,
  MAX_FRAME,
  SOCKET,
  WORKSPACE,
} from './protocol.mjs';

const COMMANDS = {
  codex: {
    file: 'codex',
    login: ['login', '--device-auth'],
    logout: ['logout'],
  },
  claude: {
    file: 'claude',
    login: ['auth', 'login'],
    logout: ['auth', 'logout'],
  },
  antigravity: {
    file: 'agy',
    login: ['login', '--no-browser'],
    logout: ['logout'],
  },
};

function launch(session, { spawn, workspace, home }) {
  if (
    !hasFields(session, ['provider', 'mode', 'problem', 'cols', 'rows']) ||
    !isSession(session) ||
    !isSize(session)
  ) {
    throw new Error('Invalid session');
  }
  const { provider, mode, problem, cols, rows } = session;
  const command = COMMANDS[provider];
  const cwd = mode === 'chat' ? join(workspace, problem) : home;
  // The parent directories of both allowed roots are immutable to the CLI.
  if (!lstatSync(cwd).isDirectory()) {
    throw new Error('Invalid working directory');
  }
  return spawn(
    `/opt/cli/bin/${command.file}`,
    mode === 'chat' ? [] : [...command[mode]],
    {
      cwd,
      cols,
      rows,
      name: 'xterm-256color',
      env: {
        HOME: home,
        USER: 'node',
        LOGNAME: 'node',
        TERM: 'xterm-256color',
        LANG: 'C.UTF-8',
        PATH: '/opt/cli/bin:/usr/local/bin:/usr/bin:/bin',
      },
    },
  );
}

export function createRunner({ spawn, workspace = WORKSPACE, home = HOME }) {
  const server = createServer((_req, res) => res.writeHead(404).end());
  const sockets = new WebSocketServer({
    server,
    maxPayload: MAX_FRAME,
    perMessageDeflate: false,
  });
  let active = false;

  sockets.on('connection', (socket) => {
    if (active) {
      socket.on('error', () => socket.terminate());
      socket.close(1013);
      return;
    }
    active = true;
    let terminal;
    let stopped = false;
    let bytes = 0;
    const timer = setTimeout(() => stop(1008), 5000);

    function stop(code) {
      if (stopped) {
        return;
      }
      stopped = true;
      clearTimeout(timer);
      socket.close(code);
      if (terminal) {
        // node-pty starts a new process group on Linux. Kill that group on
        // disconnect rather than allowing helpers to keep the terminal open.
        terminal.kill('SIGKILL');
      } else {
        active = false;
      }
    }

    socket.on('error', () => stop(1011));
    socket.on('close', () => stop(1000));
    socket.on('message', (chunk, binary) => {
      // Bound queued input even when the program stops reading its PTY.
      bytes += chunk.length;
      if (stopped || binary || bytes > 8 * MAX_BUFFER) {
        stop(1008);
        return;
      }
      try {
        const frame = JSON.parse(chunk.toString());
        if (!terminal) {
          clearTimeout(timer);
          terminal = launch(frame, { spawn, workspace, home });
          terminal.onExit(({ exitCode, signal }) => {
            active = false;
            terminal = undefined;
            stop(exitCode === 0 && !signal ? 1000 : 1011);
          });
          terminal.onData((text) => {
            if (socket.bufferedAmount + Buffer.byteLength(text) > MAX_BUFFER) {
              stop(1011);
            } else if (socket.readyState === WebSocket.OPEN) {
              socket.send(text);
            }
          });
        } else if (!isEvent(frame)) {
          stop(1008);
        } else if (frame.type === 'resize') {
          terminal.resize(frame.cols, frame.rows);
        } else {
          terminal.write(frame.data);
        }
      } catch {
        stop(1011);
      }
    });
  });

  return server;
}

if (import.meta.main) {
  const root = lstatSync(WORKSPACE);
  const home = lstatSync(HOME);
  const ipc = lstatSync('/run/sphinx');
  if (
    process.platform !== 'linux' ||
    process.pid !== 1 ||
    process.getuid() !== 1000 ||
    process.getgid() !== 10000 ||
    process.env.SPHINX_DESKTOP_KEY !== undefined ||
    !root.isDirectory() ||
    root.uid !== 10001 ||
    root.gid !== 10000 ||
    (root.mode & 0o777) !== 0o750 ||
    !home.isDirectory() ||
    home.uid !== 1000 ||
    (home.mode & 0o777) !== 0o700 ||
    !ipc.isDirectory() ||
    ipc.uid !== 1000 ||
    ipc.gid !== 10000 ||
    (ipc.mode & 0o777) !== 0o750
  ) {
    throw new Error('Invalid runner isolation');
  }
  const { default: pty } = await import('node-pty');
  // Never run this lifecycle outside a dedicated PID namespace. If a CLI
  // detaches subprocesses, exit as PID 1 so Linux also reaps every orphan.
  process.once('SIGTERM', () => process.exit(0));
  const server = createRunner({
    spawn: (file, args, options) => {
      const child = pty.spawn(file, args, options);
      let watchdog;
      return {
        onData: child.onData,
        onExit: (done) =>
          child.onExit((result) => {
            clearTimeout(watchdog);
            if (
              readdirSync('/proc').some(
                (pid) => /^\d+$/.test(pid) && pid !== '1',
              )
            ) {
              server.close();
              setTimeout(() => process.exit(0), 150);
            }
            done(result);
          }),
        resize: (cols, rows) => child.resize(cols, rows),
        write: (data) => child.write(data),
        kill: (signal) => {
          // If a PTY helper no longer belongs to the original group, retire
          // the namespace rather than permitting a second session.
          watchdog = setTimeout(() => process.exit(1), 1500);
          try {
            process.kill(-child.pid, signal);
          } catch (error) {
            if (error.code !== 'ESRCH') {
              throw error;
            }
          }
        },
      };
    },
  });
  process.umask(0o007);
  if (lstatSync(SOCKET, { throwIfNoEntry: false })?.isSocket()) {
    unlinkSync(SOCKET);
  }
  server.listen(SOCKET);
}
