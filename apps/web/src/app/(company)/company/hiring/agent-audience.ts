import { jobStep, type Step } from '../../../../lib/hiring-plan';
import { runQuery, type Context } from './agent-tools';

// 수신자 또는 작업 대상 절만 받는다. 메일 주제와 이동 목적지는 필터에 넣지 않는다.
export function audiencePlan(raw: string, ctx: Context): Step[] | undefined {
  let text = raw
    .replace(/^(?:현재|지금|이번공고의|이공고의)/, '')
    .replace(/AI(?:활용|역량)?평가/gi, 'AI평가');
  const steps: Step[] = [];
  const add = (query: Partial<Step>) =>
    steps.push(
      jobStep.parse({
        ...query,
        from: steps.length ? 'previous' : (query.from ?? 'all'),
      }),
    );
  const roles = [
    ...new Set(ctx.people.flatMap((p) => (p.position ? [p.position] : []))),
  ].sort((a, b) => b.length - a.length);
  const stages = ctx.stages ?? [
    '서류',
    'AI 평가',
    '면접',
    '처우협의',
    '합격',
    '불합격',
  ];
  let metric = '서류';
  // 순서를 보존한다. 먼저 상위 인원을 추린 다음 직무를 좁히는 것과 반대 순서는 다르다.
  while (text) {
    const filler = text.match(
      /^(?:스테이지|단계|전형|에있는|에속한|에남은|중에서|중에|중|에서|현재|모든|전원|모두|전부|전체|지원자|후보자|대상자|사람|인원|분들|직군|직무|명단|대상|선택하고|선택해서|이사람들|그사람들|골라서|뽑아서|추려서|추리고|그중|이고|이며|인|들|만|의|을|를|가|은|는|에|,)/,
    );
    if (filler) {
      text = text.slice(filler[0].length);
      continue;
    }
    const role = roles.find(
      (r) => r.trim() && text.startsWith(r.replace(/\s/g, '')),
    );
    if (role) {
      add({ roles: [role] });
      text = text.slice(role.replace(/\s/g, '').length);
      continue;
    }
    const state = [
      '채점 완료',
      '미응시',
      '응시 중',
      '제출 완료',
      '초대 전',
    ].find((s) => text.startsWith(s.replace(' ', '')));
    if (state) {
      add({ state });
      text = text.slice(state.replace(' ', '').length);
      continue;
    }
    const score = text.match(
      /^(서류|AI평가|AI)?(?:점수)?(?:가|는)?(\d{1,3})점(이상|초과|미만|이하)/,
    );
    if (score) {
      const n = Number(score[2]);
      if (n > 100) return;
      if (score[1]) metric = score[1] === '서류' ? '서류' : 'AI';
      const bounds = {
        이상: { min: n },
        초과: { gt: n },
        미만: { lt: n },
        이하: { max: n },
      }[score[3]];
      add({ conditions: [{ metric, ...bounds }] });
      text = text.slice(score[0].length);
      continue;
    }
    const rank = text.match(
      /^(서류|AI평가|AI)?(?:점수)?(상위|하위)(\d+)(?:명|등|위)(?:까지)?/,
    );
    if (rank) {
      const take = Number(rank[3]);
      if (!take || take > 5000) return;
      if (!steps.length && rank[1] === '서류') add({ stage: '서류' });
      if (rank[1]) metric = rank[1] === '서류' ? '서류' : 'AI';
      add({ order: rank[2] === '상위' ? 'high' : 'low', take, metric });
      text = text.slice(rank[0].length);
      continue;
    }
    const stage = stages.find(
      (s) => s.trim() && text.startsWith(s.replace(/\s/g, '')),
    );
    if (stage) {
      add({ stage });
      metric = stage === '서류' ? '서류' : 'AI';
      text = text.slice(stage.replace(/\s/g, '').length);
      continue;
    }
    if (!steps.length && /^(?:선택한|체크한|선택된|체크된)/.test(text)) {
      add({ from: 'selected' });
      text = text.slice(3);
      continue;
    }
    return;
  }
  return steps.length ? steps : undefined;
}

export function audienceIds(steps: Step[], ctx: Context) {
  let previous: string[] | undefined;
  for (const step of steps) {
    previous = runQuery(step, ctx, undefined, previous, new Map()).ids;
    if (!previous.length) break;
  }
  return previous ?? [];
}
