import type { Terminal } from '@xterm/xterm';
import type { Theme } from './settings';

const themes = {
  light: {
    background: '#fafafa',
    foreground: '#18181b',
    cursor: '#18181b',
    cursorAccent: '#fafafa',
    selectionBackground: '#2563eb47',
    green: '#15803d',
    brightGreen: '#15803d',
    yellow: '#8a5a00',
    brightYellow: '#8a5a00',
    white: '#52525b',
    brightWhite: '#18181b',
  },
  dark: {
    background: '#111113',
    foreground: '#f4f4f5',
    cursor: '#f4f4f5',
    cursorAccent: '#111113',
    selectionBackground: '#6ea2ff52',
  },
};
const FONT_SIZE = 13;

/**
 * 터미널 하나의 화면. React 밖에 두어, 탭을 다른 칸으로 옮기거나 다른 탭을 보고 와도 지난 출력이 남게 한다.
 * 화면은 요소를 옮겨 붙이기만 한다.
 */
export class TerminalHost {
  private terminal?: Terminal;
  private fit?: () => void;
  private element?: HTMLDivElement;
  private waiting = '';
  private size = { cols: 92, rows: 24 };
  private isOpen = false;
  /** 화면이 다 만들어지기 전에 부른 focus를 기억한다. */
  private isWanted = false;
  private look: { readonly theme: Theme; readonly scale: number } = {
    theme: 'light',
    scale: 1,
  };

  constructor(
    private readonly output: {
      readonly input: (text: string) => void;
      readonly resize: (size: { cols: number; rows: number }) => void;
    },
  ) {}

  async mount(container: HTMLElement): Promise<void> {
    if (!this.element) {
      const element = document.createElement('div');
      element.style.height = '100%';
      this.element = element;
      container.append(element);
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
      ]);
      if (this.element !== element) {
        return; // 받는 동안 화면을 닫았다.
      }
      const terminal = new Terminal({
        cursorBlink: true,
        fontFamily:
          'ui-monospace, SFMono-Regular, Menlo, Consolas, "Apple SD Gothic Neo", monospace',
        scrollback: 5000,
        screenReaderMode: false,
      });
      const addon = new FitAddon();
      terminal.loadAddon(addon);
      terminal.open(element);
      terminal.onData((text) => this.output.input(text));
      terminal.onResize(({ cols, rows }) => {
        this.size = {
          cols: Math.min(Math.max(cols, 2), 500),
          rows: Math.min(Math.max(rows, 2), 300),
        };
        this.reportSize();
      });
      this.terminal = terminal;
      this.fit = () => addon.fit();
      this.applyLook();
      terminal.write(this.waiting);
      this.waiting = '';
      if (this.isWanted) {
        this.focus();
      }
    } else {
      container.append(this.element);
    }
    this.resize();
  }

  unmount(): void {
    this.element?.remove();
  }

  resize(): void {
    // 숨은 칸에서 재면 폭이 0이 되어 줄이 모두 깨진다.
    if (this.element && this.element.clientWidth > 40) {
      this.fit?.();
    }
  }

  focus(): void {
    this.isWanted = !this.terminal;
    this.terminal?.focus();
  }

  write(text: string): void {
    if (this.terminal) {
      this.terminal.write(text);
    } else {
      this.waiting = (this.waiting + text).slice(-64_000);
    }
  }

  /** 셸이 새로 켜지면 앞선 셸의 출력을 지운다. */
  reset(tail = ''): void {
    this.terminal?.reset();
    this.waiting = '';
    this.write(tail);
  }

  setOpen(isOpen: boolean): void {
    this.isOpen = isOpen;
    this.reportSize();
  }

  setLook(theme: Theme, scale: number): void {
    this.look = { theme, scale };
    this.applyLook();
  }

  dispose(): void {
    this.terminal?.dispose();
    this.element?.remove();
    this.terminal = undefined;
    this.element = undefined;
  }

  private applyLook(): void {
    if (this.terminal) {
      this.terminal.options.theme = themes[this.look.theme];
      this.terminal.options.fontSize = FONT_SIZE * this.look.scale;
      this.resize();
    }
  }

  private reportSize(): void {
    if (this.isOpen) {
      this.output.resize(this.size);
    }
  }
}
