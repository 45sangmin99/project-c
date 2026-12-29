import { audienceIds, audiencePlan } from './agent-audience';
import { jobStep, type Step } from '../../../../lib/hiring-plan';
import {
  runQuery,
  type Applicant,
  type Context,
  type Finding,
} from './agent-tools';
import type { HiringData } from '@project-c/contracts';

const operations = {
  move: 'AI 평가',
  stage: '',
  interview: '면접',
  accept: '합격',
  reject: '불합격',
} as const;
type Operation = keyof typeof operations;
const command =
  /^(.*?)(서류합격|서류|AI(?:활용|역량)?평가|면접(?:대상)?|처우협의|최종합격|불합격|합격|탈락|다음|이전|직전)(?:스테이지|전형|단계|칸|명단)?(?:으?로|에|를|을)?(?:처리|선정|변경|옮기(?:기|자|죠|세요)|옮겨|이동|넘기자|넘겨|올리자|올려|보내기?|진행|전환|확정|추가|복귀|되돌려|돌려|돌리기)?(?:하자|할게|하기|해|시켜|시키기|해주|시켜주|해봐)?(?:줘|세요|주세요|자|봐)?[.!]*$/i;
function operationFor(destination: string): Operation | undefined {
  if (/^ai|서류합격/i.test(destination)) return 'move';
  if (destination.startsWith('면접')) return 'interview';
  if (destination === '불합격' || destination === '탈락') return 'reject';
  if (destination.endsWith('합격')) return 'accept';
}

function resolveSubject(
  ctx: Context,
  named: Applicant[],
  subject: string,
  from: Step['from'],
  last?: string[],
): Applicant[] | string | undefined {
  if (named.length) {
    // 이름을 먼저 대조한다. 이름의 끝 글자가 조사와 같을 수 있다.
    const names = [...new Set(named.map((p) => p.name))].sort(
      (a, b) => b.length - a.length,
    );
    let remaining = subject;
    const matched = new Set<string>();
    for (const name of names) {
      if (!remaining.includes(name)) continue;
      matched.add(name);
      remaining = remaining.replaceAll(name, '');
    }
    remaining = remaining.replace(
      /(?:서류(?:전형|단계|스테이지)?에서|지원자|그리고|이랑|하고|둘다|모두|전부|그럼|이제|먼저|님|씨|을|를|은|는|랑|과|와|도|,|·|및)/g,
      '',
    );
    if (remaining && /제외|빼고|말고|아니|하지마|취소/.test(remaining))
      return '이동할 지원자를 이름으로 다시 지정해 주세요.';
    if (remaining && /[가-힣]/.test(remaining))
      return '대상을 정확히 확인할 수 없어요. 처리할 지원자 이름을 알려 주세요.';
    return named.filter((p) => matched.has(p.name));
  }
  if (
    from === 'last' ||
    from === 'selected' ||
    /^(?:그럼|이제)?(?:얘|이분|그분|둘다|이둘|두명다|다|전부)?$/.test(subject)
  ) {
    const ids = from === 'selected' ? [...ctx.selected] : last;
    if (!ids?.length)
      return '대상이 비어 있어요. 지원자를 선택하거나 이름을 알려 주세요.';
    const byId = new Map(ctx.people.map((p) => [p.id, p]));
    const referenced = ids.flatMap((id) => byId.get(id) ?? []);
    if (referenced.length !== ids.length)
      return '명단이 바뀌었어요. 다시 조회해 주세요.';
    // 조건이 붙은 후속 요청을 앞선 명단 전체에 적용하지 않는다.
    const positions = [
      ...new Set(
        ctx.people.map((p) => p.position).filter((v): v is string => !!v),
      ),
    ].filter((r) => subject.includes(r.replace(/\s/g, '')));
    const remaining = positions
      .reduce((s, r) => s.replaceAll(r.replace(/\s/g, ''), ''), subject)
      .replace(
        /(?:선택한|선택된|체크한|체크된|앞에서|앞선|앞의|방금|이전결과|결과|명단|이제|그럼|여기서|그중|이중|가운데|해당|위의|위에서|그사람|이사람|그분|이분|이둘|둘다|두명다|전부|전원|모두|전체|다같이|지원자|후보|대상자|사람|인원|첫번째|두번째|세번째|네번째|다섯번째|\d+번째|얘|한명|에서|중에|중|만|들|은|는|을|를|에|이|그|다|과|와|하고|랑|및|,|·)/g,
        '',
      );
    if (remaining)
      return '어떤 지원자를 처리할지 먼저 명단을 좁히거나 보드에서 선택해 주세요.';
    const people = positions.length
      ? referenced.filter((p) => positions.includes(p.position ?? ''))
      : referenced;
    if (!people.length) return '해당 직무로 남은 지원자가 없어요.';
    if (
      people.length > 1 &&
      !(from === 'selected' && /^(?:그럼|이제|자)?$/.test(subject)) &&
      !/전체|모두|전부|전원|둘다|들|명단|선택|체크|다같이|다$/.test(subject) &&
      !positions.length
    )
      return '앞선 명단에 여러 명이 있어요. 누구를 처리할지 이름을 알려 주세요.';
    if (/둘다|두명다/.test(subject) && people.length !== 2)
      return '명단에서 두 명을 선택해 주세요.';
    return people;
  }
  if (
    /^[가-힣]{2,7}$/.test(subject) &&
    !/전체|전원|모두|서류|지원자|체크|합격|대상|사람|후보/.test(subject)
  )
    return '이 공고에서 해당 이름의 지원자를 찾지 못했습니다.';
}

// 메모 본문의 이름과 명령문은 처리 대상을 정하는 데 사용하지 않는다.
export function memoRequest(
  question: string,
  ctx: Context,
  from: Step['from'],
  last?: string[],
): Finding | string | undefined {
  if (!/메모/.test(question)) return;
  const quote = question.match(/[“‘"']([^”’"']+)[”’"']/);
  const input = (quote ? question.replace(quote[0], '') : question).replace(
    /\s/g,
    '',
  );
  if (
    /하지마|하지않|취소|지워|삭제|수정|검색|포함|적힌|기재된|찾아/.test(input)
  )
    return;
  const read =
    !quote &&
    /메모(?:내용|목록)?(?:가|는|를|도)?(?:뭐|어떤|있|알려|보여|확인|읽어)/.test(
      input,
    );
  const write =
    !!quote &&
    /메모(?:에|로|를)?(?:추가|남겨|남기|적어|작성|해|저장|달아|기록|하자)|(?:적어|남겨|저장|추가)줘/.test(
      input,
    );
  if (!read && !write) return;
  const subject = input
    .split('메모', 1)[0]
    .replace(
      /(?:이라고|라고|이란|라는|평가|에게|한테|님께|의|에|으로|로)+$/,
      '',
    );
  const candidates = ctx.people.filter(
    (p) => p.name && subject.includes(p.name),
  );
  if (!candidates.length && !subject && ctx.selected.size) from = 'selected';
  if (!candidates.length && from === 'all' && subject)
    return '메모를 확인할 지원자를 지정해 주세요.';
  const people = resolveSubject(ctx, candidates, subject, from, last);
  if (typeof people === 'string') return people;
  if (!people?.length) return '메모를 확인할 지원자를 지정해 주세요.';
  if (
    new Set(people.map((p) => p.name)).size !== people.length &&
    from !== 'selected'
  )
    return '동명이인이 있습니다. 보드에서 지원자를 선택해 주세요.';
  const body = quote?.[1].trim();
  if (write && (!body || body.length > 1000))
    return '메모는 1자에서 1,000자까지 작성할 수 있어요.';
  const result = runQuery(
    jobStep.parse({ action: write ? 'note' : 'none' }),
    { ...ctx, people },
    undefined,
    undefined,
    new Map(),
  );
  result.summary =
    people.length.toLocaleString('ko-KR') +
    '명 · ' +
    (write ? '메모 추가 검토' : '평가 메모');
  if (write) {
    result.text = body;
    result.previewAction = true;
  } else {
    const memos = new Map(people.map((p) => [p.id, p.memo]));
    for (const detail of result.details)
      detail.evidence =
        memos.get(detail.id)?.trim() || '등록된 메모가 없습니다.';
  }
  return result;
}

// 확정된 HR 지시를 명단에 연결해 확인창을 준비한다. 실제 쓰기는 보드에서만 처리한다.
export function actionRequest(
  request: string,
  ctx: Context,
  job: HiringData['jobs'][number],
  named: Applicant[],
  from: Step['from'],
  last?: string[],
  wasSelection = false,
): Finding | string | undefined {
  if (
    /하지마|하지말|하지않|보류|취소|여부|어때|어떰|가능|추천|기준|왜|어떻게|[?？]|메일|초안|안내/.test(
      request,
    )
  )
    return;
  const match = request
    .replace(/^(?:자|그럼|이제)[,.!]*(?=AI평가|면접|서류|다음|이전)/i, '')
    .match(command);
  if (
    !match ||
    !/처리|선정|변경|옮기|옮겨|이동|넘기자|넘겨|올리자|올려|보내|진행|전환|확정|추가|복귀|돌려|돌리기|시켜|시키기|합격해|합격하자/.test(
      request,
    )
  )
    return;
  const [, subject, goal] = match;
  if (!named.length) from = boardScope(subject, ctx, from, wasSelection);
  const targets = resolveSubject(ctx, named, subject, from, last);
  if (!targets || typeof targets === 'string') return targets;
  if (!targets.length)
    return '대상을 찾지 못했어요. 지원자 이름을 확인해 주세요.';
  const scoped = { ...ctx, people: targets };
  const first = targets[0];
  if (
    new Set(targets.map((p) => p.name)).size !== targets.length &&
    from !== 'selected'
  ) {
    const result = runQuery(
      jobStep.parse({}),
      scoped,
      undefined,
      undefined,
      new Map(),
    );
    result.summary =
      '동명이인이 있습니다. 지원자 카드를 확인하고 한 명을 선택해 주세요.';
    for (const row of result.details) row.label += ' · #' + row.id.slice(0, 8);
    return result;
  }
  const current = job.stages.indexOf(first.stage);
  const relative = goal === '다음' || goal === '이전' || goal === '직전';
  const destination = relative
    ? job.stages[current + (goal === '다음' ? 1 : -1)]
    : goal;
  const back = /복귀|돌려|돌리기|이전|직전/.test(request);
  const operation =
    destination &&
    (back || destination === '처우협의' || destination === '서류'
      ? 'stage'
      : operationFor(destination));
  if (
    !operation ||
    (goal === '다음' && (operation === 'accept' || operation === 'reject'))
  )
    return '다음 전형이 정해져 있지 않아요. 원하는 처리 결과를 말씀해 주세요.';
  const stage =
    operation === 'stage'
      ? job.stages.find(
          (t) =>
            t.replace(/\s/g, '').toLowerCase() ===
            destination.replace(/\s/g, '').toLowerCase(),
        )
      : operations[operation];
  if (!stage) return '공고의 전형 이름을 확인해 주세요.';
  if (operation === 'stage') {
    const index = job.stages.indexOf(stage);
    if (
      ['합격', '불합격'].includes(stage) ||
      ['합격', '불합격'].includes(first.stage) ||
      targets.some((p) => p.stage !== first.stage) ||
      (back ? index >= current : index !== current + 1)
    )
      return '현재 전형에서 이동할 수 없는 단계입니다.';
    if (
      targets.length > 1 &&
      !(
        (first.stage === '면접' && stage === 'AI 평가') ||
        (first.stage === 'AI 평가' && stage === '서류')
      )
    )
      return '해당 전형은 한 명씩 이동할 수 있어요.';
  }
  if (job.closed || !job.stages.includes(stage))
    return '현재 공고에서는 해당 전형으로 변경할 수 없어요.';
  if (operation === 'accept' && targets.length !== 1)
    return '최종 합격은 한 명씩 확인해 주세요.';
  for (const p of targets) {
    if (p.stage === stage)
      return p.name + '님은 이미 ' + stage + ' 단계입니다.';
    if (operation === 'move') {
      if (
        p.stage !== '서류' ||
        job.stages[0] !== '서류' ||
        job.stages[1] !== stage
      )
        return (
          p.name +
          '님의 현재 단계는 ' +
          p.stage +
          '입니다. 서류 단계에서만 AI 평가로 이동할 수 있습니다.'
        );
    }
    if (
      operation === 'interview' &&
      (p.stage !== 'AI 평가' || ctx.entries.get(p.id)?.state !== '채점 완료')
    )
      return p.name + '님의 AI 평가 채점 완료 여부를 확인해 주세요.';
  }
  const result = runQuery(
    jobStep.parse({
      from: from === 'selected' && !named.length ? 'selected' : 'all',
      stage: operation === 'move' ? '서류' : undefined,
      action: operation === 'stage' ? 'move' : operation,
      who: targets.length === 1 ? first.name : undefined,
    }),
    scoped,
    undefined,
    undefined,
    new Map(),
  );
  result.summary =
    operation === 'move'
      ? `서류 전형에서 AI 평가로 이동할 ${targets.length.toLocaleString('ko-KR')}명을 확인해 주세요. 확인창에서 ‘${targets.length}명 이동’을 눌러야 전형이 바뀌어요.`
      : [...new Set(targets.map((p) => p.stage))].join(', ') + ' → ' + stage;
  if (operation === 'stage') result.destination = stage;
  result.previewAction = true;
  return result;
}

// 명시한 대상이 없으면 현재 보드에서 체크한 지원자를 먼저 사용한다.
function boardScope(
  subject: string,
  ctx: Context,
  from: Step['from'],
  wasSelection: boolean,
) {
  const implicit = /^(?:그럼|이제|자)?(?:모두|전부|다|전원)?$/.test(subject);
  const group = /^(?:이|그)(?:사람들|분들|지원자들|들)(?:을|를)?$/.test(
    subject,
  );
  if ((implicit && ctx.selected.size) || (wasSelection && (implicit || group)))
    return 'selected';
  return from;
}

export function boardRequest(
  request: string,
  ctx: Context,
  named: Applicant[],
  source: Step['from'],
  last?: Finding,
): Finding | string | undefined {
  if (
    /^(?:전체|모두|전부)?(?:선택|체크)(?:을|를)?(?:다|전부|모두)?(?:해제|취소|풀어)(?:해|해줘|줘|해주세요)?[.!]*$/.test(
      request,
    )
  ) {
    return {
      step: jobStep.parse({ show: 'summary' }),
      ids: [],
      details: [],
      boardSelection: true,
      summary: '보드 선택을 해제했어요.',
    };
  }
  const match = request.match(
    /^(.*?)(?:(?:CSV|엑셀)(?:로|파일로)?(?:저장|다운로드|다운|내보내|내려받기|내려줘)|(?:AI(?:활용|역량)?평가|평가|시험)(?:를|에)?(?:배정|초대)|(?:평가)?메모(?:를)?(?:작성|추가|남기기|남겨)|선택|체크)(?:해|해줘|줘|하자|해봐|해주세요|자|하기)?[.!]*$/i,
  );
  if (
    !match ||
    /하지마|하지말|말고|취소|제외|빼고|방법|어떻게|["“”']/.test(request)
  )
    return;
  const subject = match[1].replace(/(?:에게|한테|께)$/, '');
  const verb = request.slice(match[1].length);
  const action = /csv|엑셀/i.test(verb)
    ? 'csv'
    : /배정|초대/.test(verb)
      ? 'invite'
      : /메모/.test(verb)
        ? 'note'
        : 'select';
  const all = subject.match(
    /^(서류|AI평가|면접|처우협의)?(?:전형|단계)?(?:지원자)?(?:전체|전원|모두|전부)$/i,
  );
  let from = boardScope(subject, ctx, source, !!last?.boardSelection);
  if (!subject && action === 'select') return;
  if (all && (action === 'select' || action === 'csv')) {
    const stage = all[1]?.replace(/^ai평가$/i, 'AI 평가');
    const ids = ctx.people
      .filter((p) =>
        stage ? p.stage === stage : !['합격', '불합격'].includes(p.stage),
      )
      .map((p) => p.id);
    if (!ids.length) return '해당 전형에 지원자가 없어요.';
    return boardResult(action, ids);
  }
  const plan =
    !named.length && subject ? audiencePlan(subject, ctx) : undefined;
  if (plan) {
    const ids = audienceIds(plan, ctx);
    if (!ids.length) return '조건에 맞는 지원자가 없어요.';
    if (action === 'invite') {
      const wanted = new Set(ids);
      if (
        ctx.people.some(
          (p) =>
            wanted.has(p.id) &&
            (p.stage !== 'AI 평가' || p.inviteId || ctx.entries.has(p.id)),
        )
      )
        return 'AI 평가 전형에서 아직 배정받지 않은 지원자만 선택해 주세요.';
    }
    return boardResult(action, ids);
  }
  if (!named.length && from === 'all' && subject) return;
  if (!subject && from === 'all' && last?.ids.length) from = 'last';
  const targets = resolveSubject(
    ctx,
    named,
    subject || (from === 'last' ? '앞선명단' : ''),
    from,
    last?.ids,
  );
  if (typeof targets === 'string') return targets;
  if (!targets?.length) return '대상 지원자를 먼저 선택해 주세요.';
  if (
    named.length &&
    new Set(targets.map((p) => p.name)).size !== targets.length
  )
    return '동명이인이 있어요. 보드에서 대상을 선택해 주세요.';
  if (
    action === 'invite' &&
    targets.some(
      (p) => p.stage !== 'AI 평가' || p.inviteId || ctx.entries.has(p.id),
    )
  )
    return 'AI 평가 전형에서 아직 배정받지 않은 지원자만 선택해 주세요.';
  return boardResult(
    action,
    targets.map((p) => p.id),
  );
}

function boardResult(
  action: 'select' | 'csv' | 'invite' | 'note',
  ids: string[],
): Finding {
  const count = ids.length.toLocaleString('ko-KR') + '명';
  const summary = {
    select: count + '을 선택했어요.',
    csv: count + '의 명단을 CSV로 내보냅니다.',
    invite: count + '에게 배정할 평가와 응시 기간을 확인해 주세요.',
    note: count + '에게 남길 메모를 작성해 주세요.',
  }[action];
  return {
    step: jobStep.parse({ action, show: 'summary' }),
    summary,
    ids,
    details: [],
    boardSelection: action === 'select',
    previewAction: action !== 'select',
  };
}

// 모델은 조건을 추출하고, 실행 여부는 사용자가 요청한 작업과 실제 조회 범위로 판단한다.
export function requestedBoardAction(request: string, result: Finding) {
  const { step, ids } = result;
  if (
    !ids.length ||
    step.action === 'none' ||
    /하지마|하지말|말고|취소|제외|왜|어떻게|가능|추천|여부|방법|[?？]/.test(
      request,
    )
  )
    return;
  const scoped =
    step.from !== 'all' ||
    step.who ||
    step.role ||
    step.roles?.length ||
    step.stage ||
    step.state ||
    step.records ||
    step.conditions.length ||
    step.min != null ||
    step.max != null ||
    step.take;
  if (!scoped) return;
  if (
    step.action === 'select' &&
    /(?:선택|선정|체크|골라|뽑아)(?:해|해주|하기|하자|해봐)?(?:줘요?|주세요|세요)?[.!]*$/.test(
      request,
    )
  ) {
    if (ids.length > 5000 || ['합격', '불합격'].includes(step.stage ?? ''))
      return;
    return boardResult('select', ids);
  }
  if (
    step.action === 'csv' &&
    /(?:csv|엑셀).*(?:다운|저장|내보내|내려)/i.test(request)
  )
    return boardResult('csv', ids);
  const intent = {
    invite: /배정|초대/,
    note: /메모.*(?:작성|남겨|추가|기록|저장)/,
    move: /AI(?:활용|역량)?평가.*(?:옮|이동|넘|보내|진행)/i,
    interview: /면접.*(?:옮|이동|넘|보내|진행|선정)/,
    reject: /(?:불합격|탈락)(?:으로)?(?:처리|시켜|시키기|확정)/,
    accept: /(?<!불)합격(?:으로)?(?:처리|시켜|시키기|확정)/,
  };
  if (
    step.action in intent &&
    intent[step.action as keyof typeof intent].test(request)
  ) {
    return {
      ...result,
      previewAction: true,
      reply: undefined,
      summary:
        ids.length.toLocaleString('ko-KR') + '명의 처리 대상을 확인해 주세요.',
    };
  }
}
