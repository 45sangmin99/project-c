import { jobStep } from '../../../../lib/hiring-plan';
import { audiencePlan } from './agent-audience';
import { runQuery, type Context, type Finding } from './agent-tools';

const NEED_DETAILS =
  '이동할 대상과 그중 메모를 남길 대상, 메모 문구를 확인해 주세요. 아직 변경한 내용은 없어요.';
const MOVE =
  /AI\s*(?:활용\s*|역량\s*)?평가\s*(?:스테이지|전형|단계)?\s*(?:로|으로|에)\s*(?:옮기|넘기|보내|올리|이동시키|이동하|전환하|이동한\s*뒤|옮긴\s*뒤|넘긴\s*뒤)(?:고|면서)?/i;
const QUOTED = /“([^”]*)”|‘([^’]*)’|"([^"]*)"|'([^']*)'/g;
const MARKER = '\u0001';

function readMemo(clause: string, quoted?: string) {
  // 따옴표 안의 문장은 작업 지시로 해석하지 않는다.
  const text = clause
    .trim()
    .replace(/[.!。]+$/, '')
    .trim();
  const end =
    /(?:메모|적어|기록|명시|표시|남겨|남기|추가|저장|작성|입력|써)(?:\s*(?:둬|놔|두기|놓기|두자|두어|두|놓아|해|하자|하기|자|해주|주))?(?:\s*(?:줘|주세요|세요|줘요))?$/;
  if (!end.test(text)) return;
  const base = text.replace(end, '').trim();
  if (quoted !== undefined) {
    const [target, tail, extra] = base.split(MARKER);
    if (
      tail == null ||
      extra != null ||
      !/^(?:이?라고|이?란|라는|으?로|을|를)?(?:메모(?:를|에|로)?|내용을)?$/.test(
        tail.replace(/\s/g, ''),
      )
    )
      return;
    return {
      target: target.replace(/메모\s*(?:에|로|를)?\s*[:：]?\s*$/, ''),
      text: quoted.trim(),
    };
  }
  const parts = base.match(/^([\s\S]*?)메모\s*(?:에|로|를)?\s*[:：]?\s*(.+)$/);
  if (
    !parts ||
    /(?:메모|적고|남기고|추가하고|저장하고|처리하고)/.test(parts[2])
  )
    return;
  const body = parts[2].replace(/(?:임을|이라고|라고|을|를)$/, '').trim();
  return { target: parts[1], text: body };
}

function compact(raw: string) {
  return raw
    .replace(/\s/g, '')
    .replace(/(?<=\d),(?=\d{3}(?:명|등|위))/g, '')
    .replace(
      /^(?:자|그럼|이제|그리고)?[,，]?(?:그리고)?(?:그중에서|그중|이중에서|이중|그가운데)?/,
      '',
    )
    .replace(/(?:에게|한테|께|에는|에)?(?:만|은|는)?$/, '')
    .replace(
      /(?:높은순으로|고득점순으로|높은순|고득점순|top)(\d+명)/i,
      '상위$1',
    )
    .replace(/(?<!상위)(?<!하위)(?<!\d)(\d+)(?:등|위)까지/, '상위$1명');
}

// 각 조건은 직전 결과에서만 좁힌다. 이미 이동한 뒤 서류 전형에서 순위를 재계산하지 않는다.
function resolveGroup(raw: string, ctx: Context, source?: Set<string>) {
  const scope = compact(raw);
  if (
    /^(?:(?:서류|이동한|해당|이|그)?(?:전형|지원자|사람|인원|대상자|명단)?(?:들)?)?(?:전체|전원|모두|전부|다)$/.test(
      scope,
    )
  ) {
    const ids = ctx.people.map((p) => p.id);
    for (const id of ids) source?.add(id);
    return ids;
  }
  const steps = audiencePlan(scope, ctx);
  if (!steps || steps.some((s) => s.stage && s.stage !== '서류')) return;
  // 순위·점수로 인원을 나누기 직전의 전형, 선택 및 직무 범위를 보존한다.
  let ids: string[] | undefined;
  let partitioned = false;
  for (const step of steps) {
    if (source && !partitioned && (step.take || step.conditions.length)) {
      for (const id of ids ?? ctx.people.map((p) => p.id)) source.add(id);
      partitioned = true;
    }
    if (partitioned && (step.roles?.length || step.state)) return;
    ids = runQuery(step, ctx, undefined, ids, new Map()).ids;
    if (!ids.length || (step.take && ids.length < step.take)) return;
  }
  if (source && !partitioned && ids) for (const id of ids) source.add(id);
  return ids;
}

function splitActions(raw: string) {
  const parts = raw.split(
    /(?:그리고\s*)?(?:나머지|남은|남아\s*있는)(?:\s*서류)?(?:\s*(?:사람|지원자|인원|후보자|대상자|분))?(?:들)?(?:에게|한테|께|에)?(?:는|은|도)?\s*/,
  );
  if (parts.length > 2) return;
  const first = parts[0]
    .trim()
    .replace(/[,，]$/, '')
    .trim()
    .replace(/하고$/, '해')
    .replace(/적어두고$/, '적어둬')
    .replace(/남기고$/, '남겨')
    .replace(/적고$/, '적어');
  return { first, remaining: parts[1] };
}

export function planBatch(
  request: string,
  ctx: Context,
): Finding | string | undefined {
  if (!request.includes('메모')) return;
  const quotes: string[] = [];
  const input = request.replace(QUOTED, (_full, ...groups: string[]) => {
    quotes.push(groups.slice(0, 4).find((x) => x !== undefined) ?? '');
    return MARKER;
  });
  if (
    !/메모/.test(input) ||
    !/AI\s*(?:활용\s*|역량\s*)?평가/i.test(input) ||
    !/이동|옮기|옮긴|옮겨|넘기|넘긴|넘겨|보내|올리|전환/.test(input)
  )
    return;
  if (
    request.includes(MARKER) ||
    quotes.length > 2 ||
    /["“”'‘’？?]|하지\s*(?:마|말|않)|제외|빼고|취소|말고|보류|방법|삭제/.test(
      input,
    )
  )
    return NEED_DETAILS;
  const move = input.match(MOVE);
  if (!move || move.index == null) return NEED_DETAILS;
  if (ctx.stages && (ctx.stages[0] !== '서류' || ctx.stages[1] !== 'AI 평가'))
    return '이 공고는 서류에서 AI 평가로 이동할 수 없어요.';
  const clauses = splitActions(input.slice(move.index + move[0].length));
  if (!clauses || /메일|발송/.test(clauses.first)) return NEED_DETAILS;
  const firstQuoted = clauses.first.includes(MARKER);
  const memo = readMemo(clauses.first, firstQuoted ? quotes[0] : undefined);
  if (!memo || !memo.text || memo.text.length > 1000) return NEED_DETAILS;
  const pool = ctx.people.filter((p) => p.stage === '서류');
  const source = clauses.remaining != null ? new Set<string>() : undefined;
  const ids = resolveGroup(
    input.slice(0, move.index),
    {
      ...ctx,
      people: pool,
    },
    source,
  );
  if (!ids?.length || ids.length > 5000)
    return '서류 전형에서 이동 조건과 인원수를 확인해 주세요. 한 번에 최대 5,000명까지 이동할 수 있어요.';
  const byId = new Map(pool.map((p) => [p.id, p]));
  const people = ids.flatMap((id) => byId.get(id) ?? []);
  if (people.length !== ids.length) return NEED_DETAILS;
  const moved = new Set(ids);
  const personIds = resolveGroup(memo.target, { ...ctx, people });
  if (!personIds?.length || personIds.some((id) => !moved.has(id)))
    return NEED_DETAILS;
  let rejectionIds: string[] | undefined;
  let remainingMemo: Finding['remainingMemo'];
  let extra = '';
  if (source && clauses.remaining != null) {
    const remaining = [...source].filter((id) => !moved.has(id));
    if (!remaining.length)
      return '이동하고 나면 남는 지원자가 없어 작업을 진행하지 않았어요.';
    const count = remaining.length.toLocaleString('ko-KR');
    if (
      /^(?:탈락|불합격)(?:안내|통보|결과)?(?:이메일|메일)(?:을|도)?(?:보내|발송)(?:기|하기|해|줘|해줘|세요|주세요|해주세요|자|하자)?[.!。]*$/.test(
        clauses.remaining.replace(/\s/g, ''),
      )
    ) {
      rejectionIds = remaining;
      extra = `남은 서류 지원자 ${count}명에게 보낼 불합격 안내 메일은 초안만 준비해요.`;
    } else {
      const note = readMemo(clauses.remaining, quotes[firstQuoted ? 1 : 0]);
      if (
        !note ||
        note.target.trim() ||
        !note.text ||
        note.text.length > 1000 ||
        remaining.length > 5000 ||
        /메일|발송/.test(clauses.remaining)
      )
        return NEED_DETAILS;
      remainingMemo = { personIds: remaining, text: note.text };
      extra = `남은 서류 지원자 ${count}명에게는 ‘${note.text}’ 메모를 추가해요.`;
    }
  }
  return {
    rejectionIds,
    remainingMemo,
    step: jobStep.parse({ stage: '서류', action: 'move', show: 'summary' }),
    ids,
    details: [],
    batchMemo: { personIds, text: memo.text },
    previewAction: true,
    summary: `서류 전형 ${ids.length.toLocaleString('ko-KR')}명을 AI 평가로 옮기고, 그중 ${personIds.length.toLocaleString('ko-KR')}명에게 ‘${memo.text}’ 메모를 추가할게요. ${extra} 확인 후 적용돼요.`,
  };
}
