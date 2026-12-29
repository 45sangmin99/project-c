import { IconArrowRight } from '@tabler/icons-react';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';

interface ProctoredPracticeLinkProps {
  readonly problemId: string;
  /** 풀이 화면에 그대로 넘길 값. 이어 풀 응시나 문제의 판이다. */
  readonly query?: Readonly<Record<string, string>>;
}

/** 감독 연습은 장치 설정을 위해 준비 화면을 먼저 연다. */
export function ProctoredPracticeLink({
  problemId,
  query,
}: ProctoredPracticeLinkProps) {
  const search = new URLSearchParams({ ...query, proctoring: 'on' });
  return (
    <ButtonLink
      href={`/problems/${problemId}/prepare?${search}`}
      variant={problemId === 'musinsa' ? 'secondary' : 'primary'}
      size="large"
      prefetch={false}
    >
      {problemId === 'musinsa' ? '감독 켜고 연습하기' : '실전 모의평가 시작하기'}
      <Icon icon={IconArrowRight} size={17} />
    </ButtonLink>
  );
}
