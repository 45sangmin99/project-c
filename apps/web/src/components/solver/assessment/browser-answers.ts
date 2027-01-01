import {
  browserAnswers,
  workspaceCreated,
  type BrowserAnswers,
} from '@project-c/contracts';
import { api, PracticeFailure } from '../practice/api';
import type { AnswerFile } from './assessment-sheet';

function matches(files: AnswerFile[], saved: AnswerFile[]) {
  return (
    files.length === saved.length &&
    files.every(({ path, text }) =>
      saved.some((file) => file.path === path && file.text === text),
    )
  );
}

// 같은 탭의 쓰기는 순서대로 처리한다. 다른 탭의 변경을 감지하면 최신본을 임의로 덮어쓰지 않는다.
export function browserAnswerStore(attemptId: string, initial: BrowserAnswers) {
  const base = '/' + attemptId;
  let saved = initial;
  let confirmed = true;
  let queue = Promise.resolve();
  let conflict: PracticeFailure | undefined;
  let submission: { key: string; revision: string } | undefined;

  async function write(files: AnswerFile[]) {
    if (conflict) throw conflict;
    // 직전 요청의 응답만 끊겼을 수 있다. 그때는 이전 내용으로 되돌려도 서버와 대조한다.
    if (confirmed && matches(files, saved.files)) return;
    confirmed = false;
    saved = await api(
      base + '/answers',
      browserAnswers,
      { files, revision: saved.revision },
      undefined,
      AbortSignal.timeout(15000),
    );
    confirmed = true;
  }

  function save(files: AnswerFile[], submit = false): Promise<void> {
    const pending = queue.then(async () => {
      await write(files);
      if (!submit) return;
      const { revision } = saved;
      if (submission?.revision !== revision) {
        submission = { key: crypto.randomUUID(), revision };
      }
      await api(
        base + '/submit',
        workspaceCreated,
        { stopActiveRun: false, confirmWarnings: true, revision },
        submission.key,
        AbortSignal.timeout(20000),
      );
    });
    queue = pending.catch((error: unknown) => {
      if (
        error instanceof PracticeFailure &&
        error.code === 'ANSWER_CONFLICT'
      ) {
        conflict = error;
      }
    });
    return pending;
  }

  return { save };
}
