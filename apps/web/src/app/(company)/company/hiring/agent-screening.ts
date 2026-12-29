import { jobStep, type Step } from '../../../../lib/hiring-plan';
import { addEvidence } from './agent-evidence';
import { findRecords } from './agent-records';
import { runQuery, type Context, type Finding } from './agent-tools';

export function selectRanked(request: string, ctx: Context, role?: string) {
  const verb = request.match(
    /(?:선택|선정|체크|골라|뽑아)(?:해|해주|하기|하자|해봐)?(?:줘요?|주세요|세요)?[.!]*$/i,
  );
  if (verb) return rankedScreening(request.slice(0, verb.index), ctx, role);
}

export function rankedScreening(request: string, ctx: Context, role?: string) {
  const input = request
    .replace(/^(?:자|그럼|그러면|이제|좋아)[,.!]*(?=서류)/, '')
    .replace(/(?<=\d),(?=\d{3}(?:명|등|위))/g, '');
  const scope = role ? input.replace(role.replace(/\s/g, ''), '') : input;
  const command = scope.match(
    /^(?:에서|중)?서류(?:전형|점수|평가)?(?:가|기준으로|에서|중|는)?(?:지원자)?(.+?)(?:인|인분|인사람|인분들|인사람들)?(?:지원자|사람|후보자)?(?:들)?(?:(?<!미)만|을|를)?(?:전부|모두|다)?$/i,
  );
  if (!command) return;
  // 순위만 말하면 보드 첫 행부터 그 순위까지, 한 명을 명시하면 해당 행만 선택한다.
  const single = /(?:등|위)(?:(?:한|1)명(?:만)?|만)(?:을|를)?$/.test(scope);
  const condition = single
    ? command[1].replace(/(?:한|1)명(?:만)?$/, '')
    : command[1];
  const rank = condition.match(
    /^(?:(?:상위|하위|높은순(?:으로)?|낮은순(?:으로)?|고득점순|저득점순|순으로|top|bottom)(\d+)(?:명|등|위)(?:까지|이내)?|(?:1(?:등|위)부터)?(\d+)(?:등|위)(?:까지|이내)?)$/i,
  );
  const score = condition.match(/^(\d+)점(까지|이상|부터|이하|초과|미만|만)?$/);
  const range = condition.match(/^(\d+)점?부터(\d+)점까지$/);
  if (!rank && !score && !range) {
    if (/\d+점/.test(condition))
      return '서류 점수 조건을 확인하지 못했어요. 점수 범위를 알려 주세요.';
    return;
  }
  const lowest = /^(?:하위|낮은순|저득점순|bottom)/i.test(condition);
  const take = rank ? Number(rank[1] ?? rank[2]) : undefined;
  if (take != null && (take < 1 || take > 5000))
    return '한 번에 1명부터 5,000명까지 선택할 수 있어요.';
  let min: number | undefined;
  let max: number | undefined;
  let label = '';
  if (score) {
    const value = Number(score[1]);
    if (value > 100) return '서류 점수는 0점부터 100점까지예요.';
    // 보드가 높은 점수순이므로 ‘N점까지’는 그 점수의 동점자 전원을 포함한다.
    const direction =
      score[2] === '까지' || score[2] === '부터' ? '이상' : score[2];
    if (direction === '이상') min = value;
    else if (direction === '이하') max = value;
    else if (direction === '초과') min = value + 1;
    else if (direction === '미만') max = value - 1;
    else min = max = value;
    label =
      value + '점' + (direction && direction !== '만' ? ' ' + direction : '');
  } else if (range) {
    const a = Number(range[1]),
      b = Number(range[2]);
    min = Math.min(a, b);
    max = Math.max(a, b);
    if (max > 100) return '서류 점수는 0점부터 100점까지예요.';
    label = min + '점 이상 ' + max + '점 이하';
  }
  const step = jobStep.parse({
    stage: '서류',
    metric: '서류',
    role,
    order: lowest ? 'low' : 'high',
    take,
    min,
    max,
    action: 'select',
    show: 'list',
  });
  const result = runQuery(step, ctx, undefined, undefined, new Map());
  if (single && take != null) {
    const id = result.ids[take - 1];
    if (!id) return '해당 순위에 지원자가 없어요.';
    const person = ctx.people.find((p) => p.id === id)!;
    return {
      ...result,
      boardSelection: true,
      ids: [id],
      details: [{ id, label: '서류 ' + person.screeningScore + '점' }],
      summary:
        '서류 점수 ' +
        (lowest ? '하위 ' : '') +
        take +
        '위 지원자 한 명을 선택했어요.',
    };
  }
  const n = result.ids.length;
  if (n > 5000)
    return '조건에 맞는 지원자가 5,000명을 넘어요. 점수 범위를 좁혀 주세요.';
  if (take == null) {
    const criterion = (role ? role + ' ' : '') + '서류 ' + label;
    if (!n) return criterion + ' 조건에 맞는 지원자가 없어요.';
    result.boardSelection = true;
    result.summary =
      criterion + '인 지원자 ' + n.toLocaleString('ko-KR') + '명을 선택했어요.';
    return result;
  }
  const cutoff = ctx.people.find(
    (p) => p.id === result.ids.at(-1),
  )?.screeningScore;
  if (cutoff == null) return '서류 전형에 점수가 있는 지원자가 없어요.';
  result.boardSelection = true;
  const count = n.toLocaleString('ko-KR');
  const scopeLabel = role ? role + ' ' : '';
  const group =
    n < take
      ? `서류 점수가 있는 ${count}명을 모두`
      : `서류 점수 ${lowest ? '하위' : '상위'} ${count}명을`;
  result.summary =
    scopeLabel +
    group +
    ` 선택했어요. ${lowest ? '최고점' : '최저점'}은 ${cutoff}점이에요.`;
  return result;
}

export function wantsSecondLook(request: string) {
  return (
    /(?:정량|점수|성적|수치|스펙).{0,10}(?:부족|낮|아쉽|아쉬|약|미달|모자|떨어|미흡|별로)/.test(
      request,
    ) &&
    /검토|다시볼|볼만|눈에띄|괜찮|추천|가능성|주목|돋보|살펴|강점|잠재/.test(
      request,
    ) &&
    !/AI|면접|합격|이동|넘겨|선택해|제외|\d+점|메일|메모/i.test(request)
  );
}

export async function secondLook(
  ctx: Context,
  url: string,
  signal: AbortSignal,
  source: Step['from'],
  last: Finding | undefined,
  role?: string,
  remaining = false,
): Promise<Finding> {
  // 이동 확인창이 열려 있으면 아직 전형이 서류이므로 대상 ID를 직접 제외한다.
  if (remaining) {
    const excluded =
      last?.step.action === 'move' || last?.boardSelection
        ? new Set(last.ids)
        : new Set(last?.remainingExcluded ?? ctx.selected);
    const people = ctx.people.filter(
      (p) =>
        p.stage === '서류' &&
        !excluded.has(p.id) &&
        (!role || role === p.position),
    );
    const scope = '남은 서류 지원자';
    const result = await reviewEvidence(
      ctx,
      url,
      signal,
      people,
      scope,
      role,
      undefined,
      true,
    );
    result.remainingExcluded = [...excluded];
    return result;
  }
  const stage = ctx.people.flatMap((p) =>
    p.stage === '서류' && p.screeningScore != null
      ? [{ ...p, screeningScore: p.screeningScore }]
      : [],
  );
  role ??= last?.boardSelection ? last.step.role : undefined;
  const within =
    source === 'selected'
      ? ctx.selected
      : source === 'last'
        ? new Set(last?.ids)
        : undefined;
  const pool = stage.filter(
    (p) => (!role || role === p.position) && (!within || within.has(p.id)),
  );
  const selected =
    last?.boardSelection && !within
      ? stage.filter((p) => ctx.selected.has(p.id))
      : [];
  const cutoff = selected.length
    ? Math.min(...selected.map((p) => p.screeningScore))
    : pool.reduce((sum, p) => sum + p.screeningScore, 0) /
      Math.max(1, pool.length);
  const scope =
    (role ? role + ' ' : '') +
    (selected.length
      ? '선택한 명단의 최저점(' + cutoff + '점)'
      : (within ? '해당 명단의 ' : '') +
        '서류 평균(' +
        cutoff.toFixed(1) +
        '점)');
  const eligible = pool.filter((p) => p.screeningScore < cutoff);
  return reviewEvidence(
    ctx,
    url,
    signal,
    eligible,
    scope + ' 미만',
    role,
    !pool.length
      ? '비교할 서류 점수가 없어요.'
      : scope + ' 미만인 지원자는 없어요.',
  );
}

export async function reviewEvidence(
  ctx: Context,
  url: string,
  signal: AbortSignal,
  eligible: Context['people'],
  scope: string,
  role?: string,
  emptyMessage = '서류 전형에 남은 지원자가 없어요.',
  includeChanges = false,
  count = 3,
): Promise<Finding> {
  const step = jobStep.parse({
    stage: '서류',
    metric: '서류',
    role,
    order: 'none',
    show: 'list',
    take: 5,
    records: {
      source: '서류',
      performed: true,
      terms: [['수정', '해결', '개선', '줄였', '검증']],
    },
  });
  const empty = (summary: string): Finding => ({
    step,
    summary,
    ids: [],
    details: [],
  });
  if (!eligible.length) return empty(emptyMessage);
  eligible.sort((a, b) => (b.screeningScore ?? -1) - (a.screeningScore ?? -1));
  const result = empty('');
  const reasons = new Set<string>();
  let unconfirmed = false;
  let checked = 0;
  let matched = false;
  // 전후 수치가 있는 테스트 결과와 직접 문제를 해결한 사례를 각각 원문으로 확인한다.
  const searches = includeChanges
    ? [
        jobStep.parse({
          ...step,
          records: {
            source: '서류',
            performed: true,
            terms: [],
            evidence: 'change',
          },
        }),
        step,
      ]
    : [step];
  searchEvidence: for (const search of searches) {
    const records = await findRecords(search.records!, ctx, url, signal);
    checked = Math.max(
      checked,
      eligible.filter((p) => !records.missing.has(p.id)).length,
    );
    const candidates = eligible.filter(
      (p) => records.matched.has(p.id) && !result.ids.includes(p.id),
    );
    if (!candidates.length) continue;
    matched = true;
    // 중복 사례는 건너뛰되 검색별 원문 요청은 최대 다섯 묶음으로 제한한다.
    const batchSize = search.take!;
    const limit = Math.min(
      candidates.length,
      includeChanges ? batchSize * 5 : batchSize,
    );
    for (let start = 0; start < limit; start += batchSize) {
      const batch = runQuery(
        search,
        { ...ctx, people: candidates.slice(start, start + batchSize), records },
        undefined,
        undefined,
        new Map(),
      );
      await addEvidence(batch, ctx, url, signal, false);
      for (const row of batch.details) {
        const excerpt = row.evidence;
        if (
          !excerpt ||
          /^(?:검색 이후 기록이|지원서 내용을 불러오지|확인할 수 있는 지원서)/.test(
            excerpt,
          )
        )
          continue;
        const change = search.records?.evidence === 'change';
        if (
          /싶|예정|계획|목표|하지 못|하지 않|미검증/.test(excerpt) ||
          (!change &&
            !/(?:수정|해결|개선|검증)(?:했|해|한|하였|했음|하여|하고|을 통해)|줄였/.test(
              excerpt,
            ))
        ) {
          unconfirmed = true;
          continue;
        }
        if (reasons.has(excerpt)) continue;
        reasons.add(excerpt);
        const why = change
          ? '전후 차이를 수치로 확인할 수 있어요.'
          : /줄였|단축|절감/.test(excerpt)
            ? '어떻게 줄였는지 확인해 볼 만해요.'
            : /오류|버그|문제|장애/.test(excerpt)
              ? '문제에 어떻게 대응했는지 적었어요.'
              : /검증/.test(excerpt)
                ? '결과를 어떻게 검증했는지 들어볼 만해요.'
                : '어떤 부분을 직접 바꿨는지 확인해 볼 만해요.';
        result.details.push({ ...row, evidence: why + '\n' + excerpt });
        result.ids.push(row.id);
        if (result.ids.length === count) break searchEvidence;
      }
    }
  }
  if (!checked)
    return empty(
      scope + ' ' + eligible.length + '명의 지원서 본문이 비어 있어요.',
    );
  if (!matched)
    return empty(
      scope +
        ' ' +
        checked +
        '명의 지원서를 확인했지만, 문제를 해결하거나 결과를 검증한 구체적인 사례를 찾지 못했어요.',
    );
  if (!result.details.length)
    return empty(
      unconfirmed
        ? '검색된 지원서에서 실제로 개선하거나 검증한 경험까지는 확인하기 어려웠어요.'
        : '지원서 원문을 다시 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
    );
  result.summary =
    scope +
    ' ' +
    eligible.length.toLocaleString('ko-KR') +
    '명 중 문제 해결이나 검증 경험이 구체적인 ' +
    result.ids.length +
    '명을 먼저 볼 만해요.';
  return result;
}
