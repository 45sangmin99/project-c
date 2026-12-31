import { useCallback, useMemo, useState } from 'react';
import type { WorkspaceInput } from '@project-c/contracts';
import type { FileData, PracticeLink } from './use-practice-link';

export function useBrowserLink(
  initial: () => FileData[],
  answer: (question: string, target: 'agent' | 'staff') => string,
): { link: PracticeLink; documents: FileData[] } {
  const [documents, setDocuments] = useState(initial);
  const [notice, setNotice] = useState('');
  const [opened, setOpened] = useState<PracticeLink['opened']>(null);
  const [saved, setSaved] = useState<PracticeLink['saved']>(null);
  const [current, setCurrent] = useState<PracticeLink['current']>({
    active: null,
    partial: '',
    permissions: [],
    progress: [],
    interrupted: false,
    models: ['RAON'],
    provider: 'raon',
    loginReady: true,
    state: 'RUNNING',
    history: [],
    staff: [],
    terminals: [],
    shellTail: '',
    messages: [],
  });
  const files = useMemo(
    () =>
      documents.map(({ path, text }) => ({
        path,
        size: new TextEncoder().encode(text).length,
      })),
    [documents, answer],
  );
  const send = useCallback(
    (event: WorkspaceInput) => {
      switch (event.type) {
        case 'file.read': {
          const file = documents.find(({ path }) => path === event.data.path);
          if (!file) {
            return false;
          }
          setOpened({ ...file, requestId: event.requestId });
          break;
        }
        case 'file.write':
          setDocuments((items) => [
            ...items.filter(({ path }) => path !== event.data.path),
            event.data,
          ]);
          setSaved({ path: event.data.path, requestId: event.requestId });
          break;
        case 'file.delete':
          setDocuments((items) =>
            items.filter(({ path }) => path !== event.data.path),
          );
          break;
        case 'chat.send':
          setCurrent((session) => ({
            ...session,
            messages: [
              ...session.messages,
              { role: 'user', text: event.data.text },
              {
                role: 'agent',
                text: answer(event.data.text, 'agent'),
              },
            ],
          }));
          break;
        case 'staff.send':
          setCurrent((session) => ({
            ...session,
            staff: [
              ...session.staff,
              { role: 'me', text: event.data.text },
              { role: 'staff', text: answer(event.data.text, 'staff') },
            ],
          }));
          break;
        case 'terminal.open':
          setNotice('터미널 명령을 실행하려면 가상환경에서 연습하세요.');
          return false;
      }
      return true;
    },
    [documents, answer],
  );

  return {
    documents,
    link: {
      current,
      files,
      opened,
      setOpened,
      saved,
      notice,
      setNotice,
      send,
      connected: true,
      blocked: false,
      warnings: [],
      reconnect: () => setNotice(''),
      attach: () => () => {},
    },
  };
}
