import type { ReplayCase } from './catalog';
import { previewRounds } from './practice-series';
import type { axes } from '@/components/report/triangle-scores';
export function exampleRounds({
  id: caseId,
  problemId,
  analysis,
  coaching,
  steps,
}: ReplayCase) {
  const previous = previewRounds(caseId);
  const percent = (axis: (typeof axes)[number]) =>
    Math.round((100 * analysis[axis].points) / analysis[axis].maximum);
  const scores = {
    기술: percent('기술'),
    의도: percent('의도'),
    인지: percent('인지'),
  };
  const href = '/problems/' + problemId + '/review?case=' + caseId;
  const entries = [
    ...previous.map((e) => ({ ...e, href: href + '&round=' + e.round })),
    {
      round: previous.length + 1,
      label: '평가 완료',
      feedback: {
        기술: analysis.기술.feedback,
        의도: analysis.의도.feedback,
        인지: analysis.인지.feedback,
      },
      scores,
      href,
      marks: steps.map(({ mark }) => mark),
      focus: coaching?.focus,
      summary: coaching?.summary ?? analysis.의도.feedback,
      next: coaching?.next ?? analysis.기술.feedback,
    },
  ];
  return entries;
}
