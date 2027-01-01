import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { PracticeWorkspace } from '@/components/solver/practice/practice-workspace';

export const metadata = {
  title: '새 풀이 화면',
  robots: { index: false },
};

/**
 * infra/desktop-agent/testing/local/start.sh로 켠 로컬 작업 공간에 연결한다. 로그인과 DB 없이 개발할 때만 연다.
 * studio=classic을 붙이면 같은 응시를 기존 화면으로 열어 견줄 수 있다.
 */
export default async function StudioPrototypePage({
  searchParams,
}: PageProps<'/prototype/studio'>) {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }
  await connection();
  const { attempt, studio } = await searchParams;
  return (
    <PracticeWorkspace
      problemId="local-studio"
      title="연체 안내 보내기"
      client="마을도서관"
      request="반납일이 지난 책을 찾아 안내 문자를 만듭니다. 이미 돌려준 분께도 문자가 간다는 문의가 들어와 고치려고 합니다."
      sections={[
        {
          title: '할 일',
          items: [
            '누구에게 언제 안내를 보낼지 담당자에게 확인하세요.',
            '확인한 내용대로 `src/overdue.js`를 고치세요.',
            '고친 동작을 테스트로 확인하세요.',
          ],
        },
        {
          title: '받은 자료',
          intro: '대출 자료는 `data/loans.csv`에 있습니다.',
          items: [
            '`dueDate`는 반납하기로 한 날입니다.',
            '`returnedAt`은 실제로 돌려준 날이고, 비어 있으면 아직 돌려주지 않은 책입니다.',
          ],
        },
        {
          title: '제출',
          items: ['고친 코드와 테스트를 저장하고 제출하세요.'],
        },
      ]}
      initialId={typeof attempt === 'string' ? attempt : undefined}
      isAde={studio !== 'classic'}
    />
  );
}
