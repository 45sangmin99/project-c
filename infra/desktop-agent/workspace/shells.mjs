// 응시자가 여러 개 여는 터미널이다. 하나하나는 Terminals의 bash와 같고 화면으로 보내는 이름만 다르다.
import { failure } from './local-link.mjs';
import { Terminals } from './terminal.mjs';

const maxShells = 8;
const names = {
  'terminal.output': 'shell.output', 'terminal.opened': 'shell.opened',
  'terminal.exit': 'shell.exit', 'terminal.running': 'shell.running',
};

export class Shells {
  items = new Map();

  constructor(emit, record, runs) {
    Object.assign(this, { emit, record, runs });
  }

  open(id, tree = 'main', directory) {
    if (!this.items.has(id)) {
      if (this.items.size >= maxShells) throw failure('SHELL_LIMIT');
      const shell = new Terminals(({ type, terminal: _terminal, ...rest }) => {
        if (names[type]) this.emit({ type: names[type], id, ...rest });
      }, this.record, async () => undefined);
      // 한 터미널에서 실패한 시험을 다른 터미널에서 다시 돌려도 이어진 것으로 본다.
      shell.runs = this.runs;
      Object.assign(shell, { tree, directory });
      this.items.set(id, shell);
    }
    const shell = this.items.get(id);
    shell.open('bash', undefined, shell.directory);
  }
  find(id) {
    const shell = this.items.get(id);
    if (!shell) throw failure('TERMINAL');
    return shell;
  }
  input({ id, ...data }) {
    this.find(id).input({ terminal: 'bash', ...data });
  }
  close(id) {
    this.items.get(id)?.close('bash');
    this.items.delete(id);
  }
  closeAll() {
    for (const shell of this.items.values()) shell.close('bash');
  }
  state() {
    return [...this.items].map(([id, shell]) => {
      const { terminals, shellTail, shellCommand } = shell.state();
      return { id, tree: shell.tree, isOpen: terminals.length > 0, tail: shellTail, command: shellCommand };
    });
  }
}
