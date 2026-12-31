import type { WorkspaceInput } from '@project-c/contracts';
import type { AnswerFile } from './assessment-sheet';

type Transfer = { path: string; requestId: string; text?: string };
type Pending = {
  path: string;
  requestId: string;
  read: boolean;
  settle: (reply?: Transfer) => void;
};

// 같은 소켓으로 여러 파일을 보내더라도 각 파일의 응답을 받은 뒤에만 다음 요청을 보낸다.
export function answerStorage(send: (event: WorkspaceInput) => boolean) {
  let pending: Pending | undefined;
  const saved = new Map<string, string>();
  let queue = Promise.resolve();

  function transfer(path: string, text?: string) {
    return new Promise<string>((resolve, reject) => {
      const requestId = crypto.randomUUID();
      const timer = setTimeout(() => settle(), 10000);
      function settle(reply?: Transfer) {
        clearTimeout(timer);
        pending = undefined;
        if (reply) resolve(reply.text ?? '');
        else reject(new Error('답안 파일을 확인하지 못했습니다.'));
      }
      pending = { requestId, path, read: text === undefined, settle };
      try {
        if (
          !send(
            text === undefined
              ? { type: 'file.read', requestId, data: { path } }
              : { type: 'file.write', requestId, data: { path, text } },
          )
        )
          settle();
      } catch {
        settle();
      }
    });
  }
  function enqueue<T>(run: () => Promise<T>) {
    const result = queue.then(run);
    // 실패한 내용은 저장된 값으로 취급하지 않는다. 다음 저장 요청은 다시 시도할 수 있다.
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  return {
    receive(reply: Transfer | null) {
      if (
        reply &&
        pending &&
        pending.requestId === reply.requestId &&
        pending.path === reply.path &&
        pending.read === (reply.text !== undefined)
      )
        pending.settle(reply);
    },
    disconnect() {
      pending?.settle();
      saved.clear();
    },
    restore(paths: string[]) {
      return enqueue(async () => {
        const files: AnswerFile[] = [];
        for (const path of paths) {
          const text = await transfer(path);
          saved.set(path, text);
          files.push({ path, text });
        }
        return files;
      });
    },
    save(files: AnswerFile[], force = false) {
      return enqueue(async () => {
        for (const { path, text } of files) {
          if (!force && saved.get(path) === text) continue;
          await transfer(path, text);
          saved.set(path, text);
        }
      });
    },
  };
}
