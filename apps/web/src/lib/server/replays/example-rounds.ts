import type { ReplayCase } from './catalog';
import type { axes } from '@/components/report/triangle-scores';
export function exampleRounds({
  id: caseId,
  problemId,
  analysis,
  steps,
}: ReplayCase) {
  const percent = (axis: (typeof axes)[number]) =>
    Math.round((100 * analysis[axis].points) / analysis[axis].maximum);
  const scores = {
    기술: percent('기술'),
    의도: percent('의도'),
    인지: percent('인지'),
  };
  const href = '/problems/' + problemId + '/review?case=' + caseId;
  const entries = [
    {
      round: 1,
      label: '공개 풀이 재구성',
      scores,
      href,
      marks: steps.map((step) => step.mark),
      summary: steps.at(-1)?.review ?? analysis.기술.feedback,
      next: steps.find((step) => step.retry)?.retry ?? analysis.인지.feedback,
    },
  ];
  return entries;
}
