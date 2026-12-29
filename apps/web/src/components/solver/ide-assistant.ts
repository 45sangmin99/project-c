import { createContext, useLayoutEffect, useRef, useState } from 'react';
import { ideOutput } from '@project-c/contracts';
import {
  getFiles,
  getPathError,
  getSource,
  type Chat,
  type Studio,
  type Problem,
  type WorkFile,
} from './solver';

export function applyEdits(
  problem: Problem,
  before: Studio,
  current: Studio,
  edits: WorkFile[],
  included: Set<string>,
) {
  const files = [...current.files];
  const seen = new Set<string>();
  for (const edit of edits) {
    const original = before.files.find((f) => f.name === edit.name);
    const index = files.findIndex((f) => f.name === edit.name);
    if (
      privatePath.test(edit.name) ||
      seen.has(edit.name) ||
      (original
        ? !included.has(edit.name) || original.text !== files[index]?.text
        : getPathError(edit.name, getFiles(problem, { ...current, files })))
    )
      return null;
    seen.add(edit.name);
    if (index < 0) files.push(edit);
    else files[index] = edit;
  }
  return files;
}
const privatePath =
  /(^|\/)(\.env(\..*)?|\.ssh|\.git|\.aws|\.npmrc|credentials\.json|[^/]+\.(pem|key))($|\/)/i;
export function useIdeAssistant(
  problem: Problem,
  studio: Studio,
  save: (s: Studio) => void,
) {
  const latest = useRef({ studio, save });
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    latest.current = { studio, save };
  }, [studio, save]);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  async function ask(chat: Chat, index?: number) {
    if (pending.current || !chat.draft.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    const quote = getSource(studio, chat.source);
    const question = chat.draft.trim();
    const time = Date.now();
    const editable = new Set(studio.files.map((f) => f.name));
    let remaining = 34000;
    const files = getFiles(problem, studio)
      .sort(
        (a, b) =>
          Number(b.name === chat.attachment?.name) -
          Number(a.name === chat.attachment?.name),
      )
      .flatMap(({ name, text }) => {
        if (
          privatePath.test(name) ||
          text.length > remaining ||
          name.length > 240
        )
          return [];
        remaining -= text.length;
        return [{ name, text, editable: editable.has(name) }];
      })
      .slice(0, 80);
    const history = chat.turns.slice(-4).flatMap((t) => [
      { role: 'user', content: t.question.slice(0, 1800) },
      { role: 'assistant', content: t.reply.slice(0, 1800) },
    ]);
    let reply = '라온 응답을 받지 못했습니다. 다시 시도해 주세요.';
    let edits: WorkFile[] = [];
    try {
      const response = await fetch('/api/ide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          files,
          history,
          question: [
            chat.attachment && '@' + chat.attachment.name,
            question,
            quote?.slice(0, 2000),
          ]
            .filter(Boolean)
            .join('\n'),
        }),
      });
      if (response.ok)
        ({ reply, edits } = ideOutput.parse(await response.json()));
      else if (response.status === 429)
        reply = '요청이 많습니다. 잠시 후 다시 시도해 주세요.';
      else if (response.status === 413)
        reply = '요청이 너무 큽니다. 파일이나 질문을 줄여 주세요.';
    } catch {
      if (controller.signal.aborted) return;
    } finally {
      pending.current = null;
      setBusy(false);
    }
    if (controller.signal.aborted) return;
    const { studio: now, save: commit } = latest.current;
    const updated = applyEdits(
      problem,
      studio,
      now,
      edits,
      new Set(files.map((f) => f.name)),
    );
    if (!updated) {
      reply =
        '파일이 변경됐거나 수정할 수 없는 경로입니다. 변경 사항을 적용하지 않았습니다.';
      edits = [];
    }
    if (edits.length)
      reply += '\n\n변경한 파일 · ' + edits.map((f) => f.name).join(', ');
    const turn = {
      question,
      reply,
      time,
      source: chat.source,
      file: edits[0]?.name ?? chat.attachment?.name ?? null,
    };
    const chats = now.chats.map((c, i) =>
      i !== index
        ? c
        : {
            ...c,
            ...(c.draft === chat.draft
              ? { draft: '', source: null, attachment: null }
              : {}),
            turns: [...c.turns, turn],
          },
    );
    if (index !== undefined || edits.length)
      commit({ ...now, chats, files: updated ?? now.files });
    return turn;
  }
  return { ask, busy };
}
export const IdeAssistant = createContext<ReturnType<
  typeof useIdeAssistant
> | null>(null);
