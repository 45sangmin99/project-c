import {
  countLimit,
  interpretSearch,
  pairedScores,
} from '../../app/(company)/company/hiring/agent-intent';
import type { Context } from '../../app/(company)/company/hiring/agent-tools';
import type { Step } from '../hiring-plan';

const CHECK_RANGE =
  '조건을 한 번에 적용하기 어려워요. 대상 직무와 점수 또는 상·하위 인원 범위를 확인해 주세요.';

function normalize(text: string) {
  return text.toLowerCase().replace(/\s/g, '');
}

function koreanCount(raw: string) {
  let count = 0;
  let unit = 10000;
  let digit = 0;
  for (const token of raw) {
    const power =
      token === '천' ? 1000 : token === '백' ? 100 : token === '십' ? 10 : 0;
    if (power) {
      if (power >= unit) return '0';
      count += (digit || 1) * power;
      digit = 0;
      unit = power;
    } else {
      if (digit) return '0';
      digit = '영일이삼사오육칠팔구'.indexOf(token);
    }
  }
  return String(count + digit);
}

// 메모 대상 인원과 인용문 속 숫자는 이동 인원에 포함하지 않는다.
function filterClause(question: string, action: Step['action']) {
  const text = normalize(
    question.replace(/“[^”]*”|‘[^’]*’|"[^"]*"|'[^']*'/g, ''),
  )
    .replace(
      /(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)분(?=을|만|에게|께|씩|$)/g,
      '$1명',
    )
    .replace(/쉰(?=명)/g, '50')
    .replace(/(?<=\d),(?=\d{3}(?:명|등|위))/g, '')
    .replace(/[일이삼사오육칠팔구십백천]+(?=명(?!단)|등|위)/g, koreanCount)
    .replace(
      /(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)명(?!단)/g,
      (word) => String(countLimit(word)) + '명',
    )
    .replace(/(?<!\d)1(?:등|위)부터(?=\d+(?:등|위)까지)/, '');
  if (action !== 'move') return text;
  return text
    .split(
      /(?:옮기|넘기|보내|이동하|올리|전환하|이관하|올려|옮겨|넘겨)(?:고|면서|되|는데|자|신후|줘|주세요)|(?:이동|이관|옮긴|넘긴|보낸)(?:후|뒤|,)|그중(?=상위|하위)|나머지/,
    )[0]
    .replace(/ai(?:활용|역량)?평가(?:전형|단계|스테이지)?(?:로|으로|에)/g, '');
}

function scoreBounds(
  text: string,
  metric: string,
): Pick<Step, 'min' | 'max' | 'conditions'> | undefined {
  const range = text.match(/(\d+(?:\.\d+)?)점?(?:부터|~|∼|-)(\d+(?:\.\d+)?)점/);
  const scores = [
    ...text.matchAll(
      /(\d+(?:\.\d+)?)점(이상|이하|초과|미만|부터|까지|넘|보다높|보다낮)?/g,
    ),
  ];
  if (scores.length > 2 || scores.some((m) => Number(m[1]) > 100)) return;
  if (range) {
    const pair = [Number(range[1]), Number(range[2])];
    if (Math.max(...pair) > 100 || /\d+점/.test(text.replace(range[0], '')))
      return;
    return { min: Math.min(...pair), max: Math.max(...pair), conditions: [] };
  }
  const bounds: Pick<Step, 'min' | 'max' | 'conditions'> = { conditions: [] };
  for (const [, value, op] of scores) {
    const n = Number(value);
    if (op === '이하') bounds.max = n;
    else if (op === '초과' || op === '넘' || op === '보다높')
      bounds.conditions.push({ metric, gt: n });
    else if (op === '미만' || op === '보다낮')
      bounds.conditions.push({ metric, lt: n });
    else if (op) bounds.min = n;
    else if (scores.length === 1) bounds.min = bounds.max = n;
    else return;
  }
  if (
    scores.length === 2 &&
    (Number(scores[0][1]) > Number(scores[1][1]) ||
      !/^(이상|초과)$/.test(scores[0][2]) ||
      !/^(이하|미만)$/.test(scores[1][2]))
  )
    return;
  return bounds;
}

// 도구와 명단의 출처는 호출부가 정한다. 여기서는 실제 질의에 명시된 필터만 대조한다.
export function verifiedFilter(
  question: string,
  ctx: Context,
  proposal: Step,
): Step | string {
  const text = filterClause(question, proposal.action);
  if (
    /%|퍼센트|직무별|직군별|포지션별|명씩|또는|혹은|이거나|컷이|컷은|\d+(?:등|위)(?:만|1명|부터|~|-)|(?<!\d)-\d|[0-9]점대/.test(
      text,
    )
  )
    return CHECK_RANGE;
  const positions = [
    ...new Set(
      ctx.people.map((p) => p.position).filter((p): p is string => !!p),
    ),
  ];
  const roles = positions
    .filter((p) => text.includes(normalize(p)))
    .filter(
      (p) =>
        !positions.some(
          (other) =>
            other !== p &&
            normalize(other).includes(normalize(p)) &&
            text.includes(normalize(other)),
        ),
    );
  const role = roles[0];
  if (
    roles.length > 1 ||
    (!role &&
      /백엔드|프론트엔드|모바일|데이터엔지니어|디자이너|마케터/.test(text))
  )
    return CHECK_RANGE;
  const scope = role ? text.replace(normalize(role), '') : text;
  if (/(?:상위|하위|top|bottom)\d+(?![\d명위등])/.test(scope))
    return CHECK_RANGE;
  const ranks = [...scope.matchAll(/(\d+)(명|등|위)/g)];
  const rank = ranks[0];
  if (
    ranks.length > 1 ||
    (rank && role && text.indexOf(normalize(role)) > text.indexOf(rank[0]))
  )
    return CHECK_RANGE;
  const take = rank ? Number(rank[1]) : undefined;
  if (take != null && (take < 1 || take > 5000)) return CHECK_RANGE;
  const low = /하위|저득점|낮은|오름차순|bottom/.test(scope);
  const high = /상위|고득점|높은|내림차순|top/.test(scope);
  const paired = pairedScores(scope);
  if (low && high && !paired) return CHECK_RANGE;
  const parsed = interpretSearch(scope, []);
  const ai = /ai(?:평가|점수|활용|역량|시험|총점)|인공지능평가/.test(scope);
  const aiStage = /ai평가(?:전형|단계|스테이지|에있는)/.test(scope);
  const screening = scope.includes('서류');
  const metric = paired
    ? (parsed?.metric ?? proposal.metric)
    : screening &&
        (!ai || aiStage || scope.lastIndexOf('서류') > scope.lastIndexOf('ai'))
      ? '서류'
      : ai
        ? 'AI'
        : proposal.metric;
  const stage = aiStage
    ? 'AI 평가'
    : proposal.action === 'move'
      ? '서류'
      : paired
        ? parsed?.stage
        : screening &&
            metric === '서류' &&
            !/선택한|체크한|방금|그중/.test(scope)
          ? (parsed?.stage ?? proposal.stage ?? '서류')
          : proposal.stage;
  const bounds = paired
    ? { min: undefined, max: undefined, conditions: paired }
    : scoreBounds(scope, metric);
  if (!bounds || (rank && /\d+점/.test(scope.slice(rank.index))))
    return CHECK_RANGE;
  const hasScore = /\d+점/.test(scope);
  const ties = /동점.*(?:포함|모두|같이|전부)/.test(scope);
  if (scope.includes('동점') && !ties && !/동점자(?:끼리|만)/.test(scope))
    return CHECK_RANGE;
  if (
    !take &&
    !hasScore &&
    !paired &&
    !scope.includes('동점') &&
    !ai &&
    !high &&
    !low
  ) {
    return {
      ...proposal,
      role: role ?? proposal.role,
      roles: role ? [role] : proposal.roles,
    };
  }
  return {
    ...proposal,
    role: role ?? proposal.role,
    roles: role ? [role] : proposal.roles,
    stage,
    metric,
    take,
    min: paired ? undefined : bounds.min,
    max: paired ? undefined : bounds.max,
    conditions: paired ?? bounds.conditions,
    order: paired
      ? (parsed?.order ?? 'none')
      : low
        ? 'low'
        : take || high
          ? 'high'
          : 'none',
    ties,
    tiedMetric: !ties && scope.includes('동점') ? metric : undefined,
    show: /몇명|인원수|몇사람/.test(scope)
      ? 'summary'
      : /명단|목록/.test(scope)
        ? 'list'
        : proposal.show,
  };
}
