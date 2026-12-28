import { useEffect, useState } from 'react';
import { requestReply } from './model';
import type { FileId, Turn } from './task';

export function useConversation() {
  const [question, setQuestion] = useState('');
  const [attached, setAttached] = useState<FileId[]>([]);
  const [picking, setPicking] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);

  function send(text: string, files: FileId[], draft?: string) {
    if (!text.trim() || turns.at(-1)?.mode === 'pending') return;
    setPicking(false);
    setQuestion('');
    setAttached([]);
    const snapshot = files.includes('draft') ? draft : undefined;
    setTurns((prev) => [
      ...prev,
      {
        question: text.trim(),
        files,
        draft: snapshot,
        answer: '',
        mode: 'pending',
      },
    ]);
  }

  useEffect(() => {
    if (turns.at(-1)?.mode !== 'pending') return;
    const controller = new AbortController();
    async function respond() {
      const reply = await requestReply(turns, controller.signal);
      if (controller.signal.aborted) return;
      setTurns((prev) =>
        prev.map((turn) =>
          turn.mode === 'pending' ? { ...turn, ...reply } : turn,
        ),
      );
    }
    respond().catch((error) =>
      console.error('대화를 업데이트하지 못했습니다.', error),
    );
    return () => controller.abort();
  }, [turns]);

  return {
    question,
    setQuestion,
    attached,
    setAttached,
    picking,
    setPicking,
    turns,
    send,
  };
}
