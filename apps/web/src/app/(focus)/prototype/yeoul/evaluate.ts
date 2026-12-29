import { FILES, MATERIALS, type FileId, type Turn } from './task';

export interface Finding {
  readonly app: 'slack' | 'files' | 'orca' | 'vsc';
  readonly title: string;
  readonly score: number;
  readonly summary: string;
  readonly evidence: string;
  readonly feedback: string;
  readonly checks: readonly { readonly label: string; readonly met: boolean }[];
}

interface Submission {
  readonly draft: string;
  readonly turns: readonly Turn[];
  readonly opened: readonly FileId[];
}

function finding(result: Omit<Finding, 'score'>): Finding {
  const hits = result.checks.filter((check) => check.met).length;
  return { ...result, score: Math.round((25 * hits) / result.checks.length) };
}

function quote(text: string) {
  const chars = [...text.trim().replace(/\s+/g, ' ')];
  return (
    '“' + chars.slice(0, 100).join('') + (chars.length > 100 ? '…' : '') + '”'
  );
}

// 한 문장의 기능들을 바로 뒤의 이용 상태에 연결한다. 서로 모순되는 안내는 인정하지 않는다.
function readServices(text: string) {
  const available = new Set<string>();
  const stopped = new Set<string>();
  const service = /결제|환불|주문(?:내역|기록|이력|조회)/g;
  // ‘중단되지 않음’과 ‘불가능’처럼 의미가 뒤집히는 표현을 먼저 읽는다.
  const unaffected =
    /(?:중단|제한|중지)(?:(?:되|하)?지않|[이은]?없)|영향[이은]?없/;
  const blocked =
    /(?:가능|정상)하지않|(?:할|하실|볼|보실)수가?없|불가|안(?:돼|되|됩)|못(?:해|하|합)|중단|중지|제한/;
  const allowed = /(?:할|하실|볼|보실)수가?있|가능|정상|계속(?:됩니다|돼요)/;
  const status = new RegExp(
    `${unaffected.source}|(${blocked.source})|${allowed.source}`,
    'g',
  );
  for (const line of text.split(/[.!?\n]/)) {
    let start = 0;
    for (const match of line.matchAll(status)) {
      const isStopped = match[1] !== undefined;
      const features = line.slice(start, match.index).match(service) ?? [];
      for (const name of features) {
        (isStopped ? stopped : available).add(
          name.startsWith('주문') ? '주문' : name,
        );
      }
      start = match.index + match[0].length;
    }
  }
  return {
    payment: stopped.has('결제') && !available.has('결제'),
    refund: stopped.has('환불') && !available.has('환불'),
    history: available.has('주문') && !stopped.has('주문'),
  };
}

function readFacts(notice: string) {
  // 7/8 02:00에서 공백을 없애도 날짜와 시각의 숫자가 붙지 않게 한다.
  const text = notice
    .normalize('NFKC')
    .replace(/(\d)\s+(?=\d)/g, '$1,')
    .replace(/[^\S\n]+/g, '');
  const date = /(?:^|\D)0?7(?:월0?8일|[./-]0?8(?!\d))/.test(text);
  const hours =
    /(?:^|\D)0?2(?:시(?:00?분)?|:00)?(?:부터|[-~∼〜–—])(?:오전|새벽)?0?4(?:시(?:00?분)?|:00)(?!\d)/.test(
      text,
    ) && !/오후|저녁|pm/i.test(text);
  const { payment, refund, history } = readServices(text);
  return [
    { label: '7월 8일', met: date },
    { label: '오전 2시부터 4시까지', met: hours },
    { label: '결제 중단', met: payment },
    { label: '환불 중단', met: refund },
    { label: '주문 내역 조회 가능', met: history },
  ];
}

function evaluateRequest(facts: Finding['checks']) {
  const missing = facts.filter((check) => !check.met);
  const supplied = facts.filter((check) => check.met);
  return finding({
    app: 'slack',
    title: '업무 이해',
    summary:
      missing.length === 1
        ? `‘${missing[0].label}’ 안내를 확인하기 어려워요.`
        : missing.length
          ? `업무 조건 5개 중 ${supplied.length}개를 공지에서 확인했어요.`
          : '점검 일시와 세 기능의 이용 여부를 모두 알렸어요.',
    evidence: supplied.length
      ? supplied.map((check) => check.label).join(' · ')
      : '제출문에서 일치하는 점검 조건을 찾지 못했어요.',
    feedback: missing.length
      ? `‘${missing.map((check) => check.label).join(', ')}’ 항목을 원문과 다시 대조해 보세요.`
      : '중단되는 기능과 계속 쓸 수 있는 기능을 구별해 고객이 점검 중 할 수 있는 일을 명확히 알렸어요.',
    checks: facts,
  });
}

function evaluateMaterials({
  opened,
  manual,
  facts,
}: {
  readonly opened: readonly FileId[];
  readonly manual: readonly Turn[];
  readonly facts: Finding['checks'];
}) {
  const materials = MATERIALS.filter(
    (id) =>
      opened.includes(id) || manual.some((turn) => turn.files.includes(id)),
  );
  const [date, hours, payment, refund, history] = facts;
  const usedSchedule = date.met && hours.met;
  const usedScope = payment.met && refund.met && history.met;
  return finding({
    app: 'files',
    title: '자료 활용',
    summary: materials.length
      ? `프로젝트 자료 ${materials.length}개를 직접 열거나 첨부했어요.`
      : '직접 열거나 첨부한 프로젝트 자료가 없어요.',
    evidence: materials.length
      ? materials.map((id) => FILES[id].name).join(' · ')
      : '열거나 첨부한 프로젝트 자료가 없습니다.',
    feedback: !usedScope
      ? '운영팀 자료에서 결제·환불과 주문 내역 조회에 미치는 영향을 각각 확인해 보세요.'
      : !usedSchedule
        ? '인프라팀의 점검 일정에서 날짜와 시작·종료 시각을 다시 확인해 보세요.'
        : '공지의 일시와 기능별 이용 안내가 두 팀의 자료와 일치해요.',
    checks: [
      {
        label: '점검 일정 열기 또는 첨부',
        met: materials.includes('schedule'),
      },
      {
        label: '서비스별 영향 열기 또는 첨부',
        met: materials.includes('scope'),
      },
      { label: '인프라팀 일정 반영', met: usedSchedule },
      { label: '운영팀 안내 반영', met: usedScope },
    ],
  });
}

function evaluateCollaboration({
  first,
  manual,
  facts,
}: {
  readonly first: Turn | undefined;
  readonly manual: readonly Turn[];
  readonly facts: Finding['checks'];
}) {
  const supplied = facts.filter((check) => check.met);
  const previous = readFacts(first?.answer ?? '');
  const improved = supplied.filter((check) =>
    previous.some((old) => old.label === check.label && !old.met),
  );
  const revised = Boolean(first?.answer) && improved.length > 0;
  const focused = manual.find(
    ({ question, files }) =>
      (files.length > 0 ||
        /결제|환불|주문|점검|일정|120자|공백|공지|서비스|고객/.test(
          question,
        )) &&
      /검토|대조|확인|비교|맞|체크|검증|누락|빠[진졌]|고쳐|반영|수정|추가|포함|다듬|줄여|넣어|작성|써|알려|정리|가능|[?？]/.test(
        question,
      ),
  );
  const verified = manual.find(({ question }) =>
    /검토|대조|확인해|비교|맞(?:아|나|는지|니)|체크|검증|누락|빠[진졌]|몇\s*자|글자\s*수/.test(
      question,
    ),
  );
  const complete = previous.every((check) => check.met);
  const prompt = verified ?? focused ?? manual.at(-1);
  return finding({
    app: 'orca',
    title: 'AI 협업',
    summary: revised
      ? `첫 답변에 없던 조건 ${improved.length}개를 보완했어요.`
      : prompt
        ? `RAON에 직접 ${manual.length}번 질문했어요.`
        : 'RAON에 질문하지 않고 제출했어요.',
    evidence: prompt
      ? quote(prompt.question)
      : revised
        ? improved.map((check) => check.label).join(' · ')
        : '제출 전까지 작성한 질문이 없습니다.',
    feedback: !verified
      ? '작성한 공지를 첨부하고 원문과 대조해 빠진 조건이 있는지 물어보세요.'
      : !focused
        ? '검토할 자료나 기준을 질문에 함께 넣으면 답변의 범위를 좁힐 수 있어요.'
        : '실제 고객에게 보일 문구는 검토 답변과 원문을 나란히 놓고 마지막으로 읽어 보세요.',
    checks: [
      { label: '자료나 업무 조건을 담은 요청', met: !!focused },
      { label: '검토 또는 대조 요청', met: !!verified },
      complete
        ? {
            label: '검토 후 전체 조건 유지',
            met: Boolean(verified) && facts.every((check) => check.met),
          }
        : { label: '첫 답변에서 빠진 조건 보완', met: revised },
    ],
  });
}

function evaluateOutput(draft: string, facts: Finding['checks']) {
  const length = [...draft].length;
  const relevant = facts.some((check) => check.met) || /점검/.test(draft);
  const ready =
    relevant &&
    !/공백을 포함해|자 이내입니다|초안|작성해|[\x60*]{2}|모의 대화|첨부/.test(
      draft,
    );
  const concise = length <= 120 && relevant;
  const named = /여울\s*페이/.test(draft) && /점검/.test(draft);
  const polite = relevant && /(?:니다|세요|해요|돼요|어요|아요)/.test(draft);

  return finding({
    app: 'vsc',
    title: '결과물 완성도',
    summary:
      length > 120
        ? `공백을 포함해 ${length - 120}자 초과했어요.`
        : `공백을 포함해 ${length}자로 작성했어요.`,
    evidence: draft.trim() ? quote(draft) : '제출한 문구가 없어요.',
    feedback:
      length > 120
        ? '점검 일시와 기능별 안내는 남기고 인사말이나 반복되는 표현부터 덜어 보세요.'
        : !named
          ? '어느 서비스에 관한 공지인지 알 수 있도록 여울페이 점검임을 밝혀 주세요.'
          : !ready
            ? '초안 설명이나 글자 수를 빼고 고객에게 보일 안내만 남겨 주세요.'
            : !polite
              ? '고객이 읽을 문장에 정중한 종결 표현을 사용해 보세요.'
              : '서비스 이름을 밝히고 분량에 맞춰 고객에게 정중하게 안내했어요.',
    checks: [
      { label: '여울페이 점검 명시', met: named },
      { label: '공백 포함 120자 이내 공지', met: concise },
      { label: '고객을 위한 존댓말', met: polite },
      { label: '초안 설명 없는 공지 본문', met: ready },
    ],
  });
}

export function evaluate({ draft, turns, opened }: Submission): Finding[] {
  const facts = readFacts(draft);
  return [
    evaluateRequest(facts),
    evaluateMaterials({ opened, manual: turns, facts }),
    evaluateCollaboration({ first: turns[0], manual: turns, facts }),
    evaluateOutput(draft, facts),
  ];
}
