import { ButtonLink } from '../ui/button';

interface ProctoredPracticeLinkProps {
  readonly problemId: string;
  /** 풀이 화면에 그대로 넘길 값. 이어 풀 응시나 문제의 판이다. */
  readonly query?: Readonly<Record<string, string>>;
}

/** 감독을 켠 채로 준비 화면을 연다. 감독 없이 풀 사람은 시작 버튼을 쓴다. */
export function ProctoredPracticeLink({
  problemId,
  query,
}: ProctoredPracticeLinkProps) {
  const search = new URLSearchParams({ ...query, proctoring: 'on' });
  return (
    <ButtonLink
      href={`/problems/${problemId}/prepare?${search}`}
      prefetch={false}
    >
      감독 켜고 연습하기
    </ButtonLink>
  );
}
