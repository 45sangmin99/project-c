import type { ChatLine } from './sessions-state';

/** 응시자의 요청 하나와 그에 대한 답 */
export interface Turn {
  readonly key: string;
  readonly requestId?: string;
  readonly files: readonly string[];
  readonly text: string;
  /** 붙인 그림의 수 */
  readonly images: number;
  readonly answers: readonly string[];
  /** 작업 공간을 복구하기 전의 대화 */
  readonly isRestored: boolean;
}

const attachment = /^@(\S(?:.*\S)?)$/;

/** 붙인 파일은 글의 맨 앞에 한 줄에 하나씩 적어 보낸다. AI가 경로를 그대로 읽는다. */
export function composeMessage(files: readonly string[], text: string): string {
  return [...files.map((path) => '@' + path), text].filter(Boolean).join('\n');
}

export function parseMessage(message: string): {
  readonly files: readonly string[];
  readonly text: string;
} {
  const lines = message.split('\n');
  const files: string[] = [];
  for (const line of lines) {
    const path = attachment.exec(line)?.[1];
    if (!path) {
      break;
    }
    files.push(path);
  }
  return { files, text: lines.slice(files.length).join('\n').trim() };
}

export function groupTurns(
  history: readonly ChatLine[],
  messages: readonly ChatLine[],
): Turn[] {
  const turns: Turn[] = [];
  const add = (line: ChatLine, isRestored: boolean): void => {
    const last = turns.at(-1);
    if (line.role === 'user') {
      turns.push({
        key: line.requestId ?? 'turn-' + turns.length,
        requestId: line.requestId,
        ...parseMessage(line.text),
        images: line.images ?? 0,
        answers: [],
        isRestored,
      });
    } else if (line.role === 'agent') {
      if (last) {
        turns[turns.length - 1] = {
          ...last,
          answers: [...last.answers, line.text],
        };
      } else {
        turns.push({
          key: 'turn-0',
          files: [],
          text: '',
          images: 0,
          answers: [line.text],
          isRestored,
        });
      }
    }
  };
  for (const line of history) {
    add(line, true);
  }
  for (const line of messages) {
    add(line, false);
  }
  return turns;
}

/** 목록과 탭에 쓸 이름. 첫 요청에서 따온다. */
export function sessionTitle(turns: readonly Turn[]): string {
  const first = turns.find((turn) => turn.text)?.text.replace(/\s+/g, ' ');
  if (!first) {
    return '새 세션';
  }
  const letters = Array.from(first);
  return letters.length > 18 ? letters.slice(0, 18).join('') + '…' : first;
}
