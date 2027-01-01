import type { HiringData } from '@project-c/contracts';
import { jobStep } from '../../../../lib/hiring-plan';
import type { Applicant, Context, Finding } from './agent-tools';

type Opening = HiringData['jobs'][number];
type History = HiringData['events'];
type Tally = { id: string; count: number };
export type Pipeline = {
  totals: Tally[];
  inProgress: boolean;
  jobId?: string;
  groups?: [number, number, number];
  waiting?: { total: number; shown: number };
  age?: { minimum: number; total: number; day: string };
};

function count(n: number): string {
  return n.toLocaleString('ko-KR') + '건';
}
function report(
  title: string,
  pipeline?: Pipeline,
  head?: string[],
  rows?: string[][],
): Finding {
  return {
    step: jobStep.parse({ show: 'summary' }),
    pipeline,
    ids: [],
    details: [],
    summary: [
      title,
      ...(rows ?? []).map((r) =>
        r
          .map((v, i) => (i === 0 ? v : (head?.[i] ?? '') + ' ' + v))
          .join(' · '),
      ),
    ].join('\n'),
    table: head && rows ? { head, rows } : undefined,
  };
}

const TERMINAL = new Set(['합격', '불합격']);
function isActive(p: Applicant): boolean {
  return !TERMINAL.has(p.stage);
}
function dayOf(time: number): string {
  return new Date(time + 9 * 3600_000).toISOString().slice(0, 10);
}

// 메모, 링크 발송, 평가 배정은 전형 진입으로 세지 않는다.
function eventDestination(
  message: string,
  stages: readonly string[],
): string | undefined {
  const first = message.split('\n', 1)[0].trim();
  if (first === '면접 대상자 선정') return '면접';
  if (
    first === '면접 대상 해제' ||
    first === '서류 합격 · AI 활용평가 링크 전달 (테스트 메일함)'
  )
    return 'AI 평가';
  if (first === '서류로 이동') return '서류';
  if (first === '불합격 처리') return '불합격';
  if (
    /^(지원자(?: 일괄)? 등록|불합격 취소|평가 응시자 가져오기) · /.test(first)
  ) {
    return first.split(' · ')[1];
  }
  const parts = first.replace(/ · 응시 링크 생성$/, '').split(' → ');
  return parts.length === 2 && stages.includes(parts[0]) ? parts[1] : undefined;
}

function stageEntries(
  job: Opening,
  events: History,
): Map<string, { at: number; stage: string }> {
  const result = new Map<string, { at: number; stage: string }>();
  for (const event of events) {
    const stage = eventDestination(event.message, job.stages);
    const at = Date.parse(event.at);
    if (
      stage &&
      job.stages.includes(stage) &&
      Number.isFinite(at) &&
      at > (result.get(event.personId)?.at ?? -Infinity)
    ) {
      result.set(event.personId, { at, stage });
    }
  }
  return result;
}

function groupStages(job: Opening, people: Applicant[]): string[] {
  return [...new Set([...job.stages, ...people.map((p) => p.stage)])].filter(
    (stage) => people.some((p) => p.stage === stage),
  );
}
function totalsByStage(job: Opening, people: Applicant[]): string[][] {
  return groupStages(job, people).map((stage) => [
    stage,
    count(people.filter((p) => p.stage === stage).length),
  ]);
}

function deduplicate(people: Applicant[]): string {
  const keys = people.map((p) => p.email.trim().toLowerCase()).filter(Boolean);
  const unknown = people.length - keys.length;
  const known = new Set(keys).size;
  if (unknown) {
    return (
      (keys.length
        ? '이메일로 확인된 고유 인원 ' + known.toLocaleString('ko-KR') + '명. '
        : '') +
      '이메일 없는 ' +
      count(unknown) +
      '은 중복 여부를 확인할 수 없어 전체 고유 인원은 미확정입니다.'
    );
  }
  return '이메일 중복 제외 ' + known.toLocaleString('ko-KR') + '명';
}

function openingTotals(
  jobs: Opening[],
  people: Applicant[],
  inProgress: boolean,
  request: string,
): Finding {
  const members = new Map<string, Applicant[]>();
  for (const job of jobs) members.set(job.id, []);
  const included: Applicant[] = [];
  for (const p of people) {
    const group = members.get(p.jobId);
    if (!group || (inProgress && !isActive(p))) continue;
    group.push(p);
    included.push(p);
  }
  const asc = /적은순|적은공고|오름차순/.test(request);
  const order = jobs
    .map((job) => ({ job, people: members.get(job.id) ?? [] }))
    .sort(
      (a, b) =>
        (asc ? 1 : -1) * (a.people.length - b.people.length) ||
        a.job.title.localeCompare(b.job.title, 'ko'),
    );
  const pipeline: Pipeline = {
    totals: order.map((g) => ({ id: g.job.id, count: g.people.length })),
    inProgress,
  };
  const byStage = /전형별|단계별|스테이지별|전형마다|각전형|단계인원/.test(
    request,
  );
  const rows = order.map(({ job, people }) => [
    job.title,
    count(people.length),
    ...(byStage
      ? [
          totalsByStage(job, people)
            .map((r) => r.join(' '))
            .join(' · ') || '–',
        ]
      : []),
  ]);
  rows.push(['합계', count(included.length), ...(byStage ? [''] : [])]);
  return report(
    [
      (jobs.every((j) => !j.closed) ? '진행 중인 ' : '') +
        '공고 ' +
        jobs.length +
        '개 · ' +
        (inProgress
          ? '최종 합격·불합격 제외'
          : '현재 전형 기준, 지원 건별 집계'),
      /중복|실인원|순인원|고유인원|유니크/.test(request)
        ? deduplicate(included)
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
    pipeline,
    byStage ? ['공고', '지원 건', '전형별 건수'] : ['공고', '지원 건'],
    rows,
  );
}

const ONE_DAY = 86_400_000;
function waitingReport(
  job: Opening,
  people: Applicant[],
  events: History,
  state: Pipeline,
  q: string,
  now: number,
): Finding {
  const day = dayOf(now);
  const entries = stageEntries(job, events);
  const ages = people.filter(isActive).map((p) => {
    const event = entries.get(p.id);
    const entry =
      event?.stage === p.stage && event.at <= now ? dayOf(event.at) : undefined;
    const days = entry
      ? (Date.parse(day) - Date.parse(entry)) / ONE_DAY
      : undefined;
    return { p, entry, days };
  });
  const basis =
    job.title +
    '\n' +
    day +
    ' 한국 시간 · 현재 전형 진입 기록부터 지난 달력 일수. 기록이 없으면 미확인.';
  const interval = q.match(/(\d+)(?:일)?[~～\-–](\d+)일/);
  const limits = Array.from(
    q.matchAll(/(\d+)일(?:이상|넘게|초과|째|부터|기준)/g),
    (m) => Number(m[1]) + Number(/초과|넘게/.test(m[0])),
  );
  const requested = interval
    ? (limits.find((limit) => limit > Number(interval[2])) ?? limits.at(-1))
    : limits.at(-1);
  const first = interval ? Number(interval[1]) : (requested ?? 0);
  const upper = interval ? Number(interval[2]) : undefined;
  if (
    upper !== undefined &&
    (upper < first || (requested != null && requested <= upper))
  ) {
    return report(
      '대기 일수 구간이 겹칩니다. 시작과 끝을 확인해 주세요.',
      state,
    );
  }
  const high = upper !== undefined ? (requested ?? upper + 1) : undefined;
  const list =
    /식별자|명단|이름|누구|최대\d+명|오래기다|오래대기|목록|목록으로/.test(q);
  if (list) {
    const sorted = ages
      .filter((a) => (a.days == null ? first === 0 : a.days >= first))
      .sort(
        (a, b) =>
          (b.days ?? -1) - (a.days ?? -1) || a.p.id.localeCompare(b.p.id),
      );
    const take = Math.min(50, Number(q.match(/(\d+)명/)?.[1] ?? 5));
    const shown = sorted.slice(0, take);
    const missing = ages.filter((a) => a.days == null).length;
    const ids = /식별자|지원(?:건|자)(?:id|번호)|고유번호/i.test(q);
    const rows = shown.map(({ p, entry, days }, i) => [
      ids ? p.id : String(i + 1),
      p.stage,
      entry ?? '미확인',
      days == null ? '미확인' : days + '일',
    ]);
    const label =
      '전형 진행 중 ' +
      count(sorted.length) +
      ' 중 ' +
      count(shown.length) +
      ' 표시 · 진입일 미확인 ' +
      count(missing);
    return report(
      basis + '\n' + label,
      { ...state, waiting: { total: sorted.length, shown: shown.length } },
      [ids ? '지원 건 ID' : '순번', '전형', '진입일', '대기'],
      rows,
    );
  }
  const head = [
    '전형',
    upper == null ? first + '일 이상' : first + '~' + upper + '일',
    ...(high == null ? [] : [high + '일 이상']),
    '진입일 미확인',
  ];
  const stages = groupStages(
    job,
    ages.map((a) => a.p),
  );
  function buckets(stage?: string): number[] {
    const items = stage ? ages.filter((a) => a.p.stage === stage) : ages;
    return [
      items.filter(
        (a) =>
          a.days != null &&
          a.days >= first &&
          (upper == null || a.days <= upper),
      ).length,
      ...(high == null
        ? []
        : [items.filter((a) => a.days != null && a.days >= high).length]),
      items.filter((a) => a.days == null).length,
    ];
  }
  const totals = buckets();
  const sum = totals.slice(0, -1).reduce((a, b) => a + b, 0);
  const check =
    state.age &&
    state.age.minimum === first &&
    state.age.day === day &&
    high != null &&
    upper != null &&
    high === upper + 1
      ? '\n' +
        totals.slice(0, -1).join(' + ') +
        ' = ' +
        count(sum) +
        ' · 이전 ' +
        count(state.age.total) +
        (sum === state.age.total ? '과 일치' : '과 다릅니다.')
      : '';
  return report(
    basis + check,
    { ...state, age: { minimum: first, total: sum, day } },
    head,
    [
      ...stages.map((stage) => [stage, ...buckets(stage).map(count)]),
      ['합계', ...totals.map(count)],
    ],
  );
}

function verify(job: Opening, state: Pipeline): Finding {
  const expected = state.totals.find((r) => r.id === job.id)?.count;
  const groups = state.groups;
  const answers = [job.title];
  if (expected != null && groups) {
    const sum = groups.reduce((l, r) => l + r, 0);
    answers.push(
      '첫 전형 미통과·통과·미확인 합계 ' +
        groups.map((n) => n.toLocaleString('ko-KR')).join(' + ') +
        ' = ' +
        count(sum) +
        ' · 처음 집계한 ' +
        count(expected) +
        (sum === expected ? '과 일치합니다.' : '과 다릅니다.'),
    );
  }
  if (state.waiting) {
    const { total, shown } = state.waiting;
    answers.push(
      '전형 진행 중 ' +
        count(total) +
        ' 중 ' +
        count(shown) +
        (shown < total ? '만 표시한 일부입니다.' : '을 모두 표시했습니다.'),
    );
  }
  return report(
    answers.length > 1 ? answers.join('\n') : '대조할 이전 집계가 없습니다.',
    state,
  );
}

// 회사 전체는 읽기 전용이다. 다른 공고의 지원 건을 현재 보드의 조작 대상으로 전달하지 않는다.
export function pipelineAnswer(
  ctx: Context,
  current: Opening,
  question: string,
  previous?: Pipeline,
): Finding | undefined {
  const q = question.replace(/\s/g, '');
  const all =
    /공고별|각공고|공고마다|전체공고|모든공고|공고들|여러공고|공고간/.test(q);
  const pick =
    /(?:가장|제일|최다|최소|1위|첫번째|많은순|적은순).{0,18}공고|공고(?:들)?중.{0,20}(?:가장|제일|최다|최소|1위|첫번째)/.test(
      q,
    ) && !/공고별|각공고|공고마다/.test(q);
  const age =
    /대기일|대기기간|머문지|머문기간|체류기간|체류일|며칠|진입일|들어온지|\d+일(?:이상|초과|기준|부터)/.test(
      q,
    ) && !/마감일|초대일|응시기한/.test(q);
  const first =
    /첫(?:번째)?전형|최초전형|1차전형/.test(q) && /통과|넘긴|넘어|진출/.test(q);
  const verifyRequest =
    !!previous && /검산|합계가맞|합이맞|합이일치|일부인지/.test(q);
  const follow =
    !!previous &&
    /그공고|같은공고|선택한공고|방금고른|위공고|그중|앞선공고/.test(q);
  if (
    /가상(?:의|지원|정보|자료|인물|후보|사례|데이터)|대화(?:안)?에서만/.test(q)
  )
    return;
  if (
    !all &&
    !pick &&
    !first &&
    !age &&
    !verifyRequest &&
    !(follow && /인원|단계별|전형별|합계/.test(q))
  )
    return;
  const org = ctx.organization;
  if ((all || pick) && !org)
    return report('현재 공고만 열려 있어 다른 공고와 비교할 수 없어요.');
  const jobs = org?.jobs ?? [current];
  const members = org?.people ?? ctx.people;
  const open = jobs.filter((j) =>
    /마감된공고만|종료된공고만/.test(q)
      ? j.closed
      : /마감포함|마감된공고도|마감공고까지/.test(q) || !j.closed,
  );
  const inProgress =
    /진행중인(?:지원|사람)|전형진행중|진행중인원|진행중지원자/.test(q);
  if (all && !pick) {
    return openingTotals(open, members, inProgress, q);
  }
  let state =
    /(?:원래|지금보고있는|현재|현재열린|이)공고/.test(q) && !follow
      ? undefined
      : previous;
  if (pick && !state)
    state = openingTotals(open, members, inProgress, q).pipeline;
  const top = pick
    ? [...(state?.totals ?? [])].sort(
        (a, b) =>
          (/적은|최소/.test(q) ? 1 : -1) * (a.count - b.count) ||
          (jobs.find((j) => j.id === a.id)?.title ?? '').localeCompare(
            jobs.find((j) => j.id === b.id)?.title ?? '',
            'ko',
          ),
      )[0]
    : undefined;
  if (pick && !top) return report('대상 공고가 없습니다.');
  const jobId =
    top?.id ??
    ((follow || verifyRequest || first || age) &&
    !/(?:원래|현재열린|지금보고있는)공고/.test(q)
      ? state?.jobId
      : undefined) ??
    current.id;
  const job = jobs.find((j) => j.id === jobId);
  if (!job) return report('공고 정보가 바뀌었어요. 다시 조회해 주세요.');
  const people = members.filter(
    (p) => p.jobId === job.id && (!state?.inProgress || isActive(p)),
  );
  const same = state?.jobId === jobId;
  const snapshot: Pipeline = {
    ...(same ? state : {}),
    jobId,
    totals: state?.totals ?? [{ id: jobId, count: people.length }],
    inProgress: state?.inProgress ?? false,
  };
  if (verifyRequest && !age) return verify(job, snapshot);
  const later = (p: Applicant) =>
    job.stages.indexOf(p.stage) > 0 && p.stage !== '불합격';
  if (age) {
    const requestedStages = job.stages.filter(
      (stage) =>
        !TERMINAL.has(stage) &&
        q.toLowerCase().includes(stage.toLowerCase().replace(/\s/g, '')),
    );
    const waiting = people.filter(
      (p) =>
        (!first || later(p)) &&
        (!requestedStages.length || requestedStages.includes(p.stage)),
    );
    return waitingReport(
      job,
      waiting,
      org?.events ?? [],
      snapshot,
      q,
      ctx.now ?? Date.now(),
    );
  }
  if (first) {
    const notPassed = people.filter((p) => p.stage === job.stages[0]).length;
    const passed = people.filter(later).length;
    const groups: [number, number, number] = [
      notPassed,
      passed,
      people.length - passed - notPassed,
    ];
    return report(
      job.title +
        ' · ' +
        count(people.length) +
        '\n현재 단계 기준. 첫 전형에 남은 지원 건은 미통과, 탈락 단계가 불분명한 건은 미확인입니다.',
      { ...snapshot, groups },
      ['첫 전형', '지원 건'],
      [
        ['미통과', count(notPassed)],
        ['통과', count(passed)],
        ['미확인', count(groups[2])],
        ['합계', count(people.length)],
      ],
    );
  }
  return report(
    job.title,
    snapshot,
    ['현재 전형', '지원 건'],
    [...totalsByStage(job, people), ['합계', count(people.length)]],
  );
}
