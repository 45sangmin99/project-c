import { IconArrowRight } from '@tabler/icons-react';
import { preparationHref } from '../solver/practice/practice-surface';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';

interface ProctoredPracticeLinkProps {
  readonly problemId: string;
  /** 풀이 화면에 그대로 넘길 값. 이어 풀 응시나 문제의 판이다. */
  readonly versionId?: string;
  readonly attemptId?: string;
}

/** 실전 모의평가는 감독 장치 설정을 위해 준비 화면을 먼저 연다. */
export function ProctoredPracticeLink({
  problemId,
  versionId,
  attemptId,
}: ProctoredPracticeLinkProps) {
  return (
    <ButtonLink
      href={preparationHref(problemId, versionId, attemptId)}
      variant="primary"
      size="large"
      prefetch={false}
    >
      실전 모의평가 시작하기
      <Icon icon={IconArrowRight} size={17} />
    </ButtonLink>
  );
}
