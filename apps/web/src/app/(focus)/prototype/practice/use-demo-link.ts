import { useCallback, useMemo, useState } from 'react';
import type { WorkspaceInput } from '@project-c/contracts';
import type {
  FileData,
  PracticeLink,
} from '@/components/solver/practice/use-practice-link';
import manifest from '../../../../../public/problems/musinsa/manifest.json';

export const PROBLEM = {
  problemId: 'musinsa',
  title: manifest.title,
  client: manifest.client,
  request: manifest.request,
  sections: manifest.sections,
};

const INITIAL_FILES: FileData[] = [
  {
    path: 'PROBLEM.md',
    text: [
      '# ' + PROBLEM.title,
      PROBLEM.request,
      ...PROBLEM.sections.map(({ title, items }) =>
        ['## ' + title, items.map((item) => '- ' + item).join('\n')].join(
          '\n\n',
        ),
      ),
    ].join('\n\n'),
  },
  {
    path: 'enroll.sql',
    text: `BEGIN;

-- 같은 강좌의 신청을 순서대로 처리합니다.
SELECT id FROM courses WHERE id = $1 FOR UPDATE;

INSERT INTO enrollments (course_id, student_id)
SELECT id, $2 FROM courses
WHERE id = $1
  AND capacity > (
    SELECT count(*) FROM enrollments WHERE course_id = $1
  )
ON CONFLICT (course_id, student_id) DO NOTHING
RETURNING course_id, student_id;

COMMIT;`,
  },
];

export function useDemoLink(): { link: PracticeLink; documents: FileData[] } {
  const [documents, setDocuments] = useState(INITIAL_FILES);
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
    [documents],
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
                text: 'enroll.sql에서 강좌 행을 먼저 잠그고 남은 자리를 확인해요. 동시에 요청 100개를 보내서 실제 등록 건수가 한 건인지 확인해 보세요.',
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
              { role: 'staff', text: PROBLEM.request },
            ],
          }));
          break;
        case 'terminal.open':
          setNotice('데모에서는 터미널 명령을 실행할 수 없어요.');
          return false;
      }
      return true;
    },
    [documents],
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
