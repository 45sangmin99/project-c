import { useBrowserLink } from '@/components/solver/practice/use-browser-link';
import type { FileData } from '@/components/solver/practice/use-practice-link';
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

export function useDemoLink() {
  return useBrowserLink(
    () => INITIAL_FILES,
    (_, target) =>
      target === 'staff'
        ? PROBLEM.request
        : 'enroll.sql에서 강좌 행을 먼저 잠그고 남은 자리를 확인해요. 동시에 요청 100개를 보내서 실제 등록 건수가 한 건인지 확인해 보세요.',
  );
}
