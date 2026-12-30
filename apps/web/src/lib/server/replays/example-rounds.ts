import type { ReplayCase } from './catalog';
import { previewRounds } from './practice-series';
import type { axes } from '@/components/report/triangle-scores';
export function exampleRounds({
  id: caseId,
  problemId,
  analysis,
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
      label: '공개 풀이 재구성',
      scores,
      href,
      marks: steps.map((step) => step.mark),
      summary:
        '같은 학생이 7개 강좌에 동시에 신청했을 때 6건만 성공하고 나머지 1건은 학점 초과로 거절되는 것까지 확인했어요.',
      next: '마지막 한 자리의 당첨자와 실제 등록자가 일치하는지 확인해 보세요.',
    },
  ];
  return entries;
}
