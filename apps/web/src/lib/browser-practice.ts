import type { PublicProblem } from '@project-c/contracts';

export function canPracticeInBrowser(problem?: PublicProblem) {
  return (
    !!problem?.workspace &&
    problem.source !== '회원 출제' &&
    problem.attachments.length === 0
  );
}
