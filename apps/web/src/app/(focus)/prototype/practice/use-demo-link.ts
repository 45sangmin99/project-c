import { useCallback, useEffect, useMemo, useState } from 'react';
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

const REHEARSAL_DELAY_MS = 5000;

function rehearsalFiles(prompt: string): FileData[] {
  return [
    ...INITIAL_FILES.slice(1),
    {
      path: 'docs/REQUIREMENTS.md',
      text: '같은 강좌의 잔여석을 둘 이상의 요청이 동시에 읽지 않도록 강좌 행을 먼저 잠급니다. 잠금을 얻은 뒤 등록된 인원을 다시 세고 정원과 비교합니다.',
    },
    {
      path: 'README.md',
      text: '정원이 한 자리 남은 강좌에 서로 다른 학생 100명이 신청했을 때 성공 응답과 등록 인원 증가량이 모두 1인지 확인합니다. 이 시연에서는 실제 부하 테스트를 실행하지 않습니다.',
    },
    { path: 'prompts/request.md', text: prompt },
  ];
}

export function useDemoLink(
  model?: string | null,
  isMockExam = false,
): {
  link: PracticeLink;
  documents: FileData[];
} {
  const rehearsal = model !== undefined;
  const [documents, setDocuments] = useState(() =>
    rehearsal ? INITIAL_FILES.slice(0, 1) : INITIAL_FILES,
  );
  const [notice, setNotice] = useState('');
  const [opened, setOpened] = useState<PracticeLink['opened']>(null);
  const [saved, setSaved] = useState<PracticeLink['saved']>(null);
  const [current, setCurrent] = useState<PracticeLink['current']>({
    active: null,
    partial: '',
    permissions: [],
    progress: [],
    interrupted: false,
    models: rehearsal ? ['라온', 'Codex', 'Claude Code'] : ['RAON'],
    loginReady: true,
    state: 'RUNNING',
    history: [],
    staff: [],
    terminals: [],
    shellTail: '',
    messages: [],
  });
  const reply = useCallback(
    (prompt: string) => {
      if (rehearsal) {
        // 생성 중 사용자가 직접 저장한 파일은 덮어쓰지 않는다.
        const examples = rehearsalFiles(prompt);
        setDocuments((items) => [
          ...items,
          ...examples.filter(
            (example) => !items.some((item) => item.path === example.path),
          ),
        ]);
      }
      setCurrent((session) => ({
        ...session,
        active: null,
        partial: '',
        messages: [
          ...session.messages,
          {
            role: 'agent',
            text: rehearsal
              ? '시연용 풀이 예시를 작업 폴더에 준비했어요. enroll.sql에서 강좌 행을 먼저 잠그고 최신 등록 인원을 확인합니다. 설계 근거는 docs/REQUIREMENTS.md, 테스트 계획은 README.md에서 확인하세요.'
              : 'enroll.sql에서 강좌 행을 먼저 잠그고 남은 자리를 확인해요. 동시에 요청 100개를 보내서 실제 등록 건수가 한 건인지 확인해 보세요.',
          },
        ],
      }));
    },
    [rehearsal],
  );
  const { active, messages } = current;
  useEffect(() => {
    if (!active) return;
    const prompt = messages.at(-1)?.text ?? '';
    const writing = window.setTimeout(() => {
      setCurrent((session) => ({
        ...session,
        partial: 'enroll.sql에 정원 확인과 신청 처리를 작성하고 있어요…',
      }));
    }, 1600);
    const planning = window.setTimeout(() => {
      setCurrent((session) => ({
        ...session,
        partial: '동시 신청 테스트 계획을 README.md에 정리하고 있어요…',
      }));
    }, 3400);
    const finish = window.setTimeout(() => reply(prompt), REHEARSAL_DELAY_MS);
    return () => {
      window.clearTimeout(writing);
      window.clearTimeout(planning);
      window.clearTimeout(finish);
    };
  }, [active, messages, reply]);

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
          if (active) return false;
          setCurrent((session) => ({
            ...session,
            active: isMockExam ? event.requestId : null,
            partial: isMockExam
              ? 'PROBLEM.md에서 수강신청 조건을 확인하고 있어요…'
              : '',
            interrupted: false,
            messages: [
              ...session.messages,
              { role: 'user', text: event.data.text },
            ],
          }));
          if (!isMockExam) reply(event.data.text);
          break;
        case 'chat.cancel':
          if (active === event.requestId) {
            setCurrent((session) => ({
              ...session,
              active: null,
              partial: '',
              interrupted: true,
            }));
          }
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
    [documents, isMockExam, active, reply],
  );

  return {
    documents,
    link: {
      current: rehearsal
        ? {
            ...current,
            model: model ?? undefined,
            state: model ? 'RUNNING' : 'READY',
          }
        : current,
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
