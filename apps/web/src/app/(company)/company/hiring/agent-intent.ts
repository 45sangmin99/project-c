import { jobStep, type Step } from '../../../../lib/hiring-plan';

function compact(q: string) {
  return q.toLowerCase().replace(/\s|[?!？,·]|\.(?!\d)/g, '');
}

export function searchSource(question: string): Step['from'] {
  const text = compact(question);
  if (/체크한|체크된|선택한|선택된|고른사람/.test(text)) return 'selected';
  if (/새로찾|새로검색|전체에서|공고전체|다른직무/.test(text)) return 'all';
  if (
    /(그|이|해당|위|방금)(중|안에서|사람|명단|후보|지원자|인원|결과|대상|가운데)|여기서|이들|그들|이분|그분|앞의|방금|앞서|앞에서|위의|위에서|이전결과|번째|로만필터|만추려|만남겨|만다시/.test(
      text,
    )
  )
    return 'last';
  return 'all';
}
const missed = /탈락|불합격|서탈|떨어[졌진지]|미통과|통과하지못|통과못/;
const notAdvanced =
  /ai(?:활용)?평가(?:전형|단계)?(?:에|로)?(?:못|안)(?:올라|넘어|갔|간|가)|ai평가(?:에|로)?(?:올라|넘어)?가지못/;
const remained =
  /서류(?:전형|단계|스테이지)?(?:에|에서|로)?남[은아았겨]|서류(?:전형)?에머[무문]/;
const noteworthy =
  /눈에띄|눈에뛰|눈에들|아까운|아깝|아쉬|재검토|다시볼|다시보|다시봐|놓친|주목|돋보|두드러|인상적|괜찮/;
const otherWork =
  /메일|안내|작성|csv|엑셀|내려|선택해|이동시|보내|면접질문|배정|초대(?!전)|메모|저장|추가|처리해|승격|내보|옮|발송|비교|이유|분석|지원동기|경력|프로젝트|기술|질문|초안|삭제|취소/;
const high =
  /높|좋|뛰어|잘[본봤보하한했]|잘친|잘나|우수|상위|고득점|강한|평균(?:보다)?이상|평균초과/;
const low =
  /낮|저조|부족|못[본봤보하한했]|아쉬|하위|저득점|약한|평균(?:보다)?이하|평균미만/;
const metricNames =
  /서류|ai(?:활용|역량)?(?:평가|시험|테스트|점수)?|인공지능평가/g;
type Condition = Step['conditions'][number];

function scoreCondition(metric: string, clause: string): Condition | undefined {
  const bounds = clause.match(
    /(\d+(?:\.\d+)?)점?(이하|이상|초과|넘|미만|보다높|보다낮)/,
  );
  if (bounds) {
    const n = Number(bounds[1]);
    switch (bounds[2]) {
      case '이하':
        return { metric, max: n };
      case '이상':
        return { metric, min: n };
      case '미만':
      case '보다낮':
        return { metric, lt: n };
      default:
        return { metric, gt: n };
    }
  }
  if (/\d+점|\d+%/.test(clause) || low.test(clause) === high.test(clause))
    return;
  return { metric, relative: low.test(clause) ? 'below' : 'above' };
}

// 서류와 AI에 붙은 방향 및 경계를 각각 보존한다. 예를 들어 "서류가 낮다"는 AI 오름차순과 무관하다.
export function pairedScores(question: string): Step['conditions'] | undefined {
  const text = compact(question).replace(/^반대로/, '');
  const matches = Array.from(text.matchAll(metricNames));
  if (
    matches.length < 2 ||
    /또는|아니면|이거나|각각|따로|혹은|반대로/.test(text)
  )
    return;
  const conditions: Step['conditions'] = [];
  for (const [i, m] of matches.entries()) {
    const clause = text.slice(m.index + m[0].length, matches[i + 1]?.index);
    if (
      /^(?:점수|총점)?(?:가|는|이|을|를)?(?:높은순|낮은순|오름차순|내림차순|순으로)/.test(
        clause,
      )
    )
      continue;
    const condition = scoreCondition(m[0] === '서류' ? '서류' : 'AI', clause);
    if (!condition) return;
    conditions.push(condition);
  }
  if (conditions.length === 2 && conditions[0].metric !== conditions[1].metric)
    return conditions;
}

export function screeningReview(question: string): boolean {
  const text = compact(question);
  return (
    notAdvanced.test(text) ||
    ((missed.test(text) || remained.test(text)) &&
      !/불합격처리|면접(?:에서)?탈락|ai(?:평가)?(?:에서)?탈락/.test(text) &&
      (noteworthy.test(text) ||
        /서류(?:전형)?(?:에서|로|에)?(?:탈락|불합격|떨어|미통과)|서탈|탈락자/.test(
          text,
        )))
  );
}

export function countLimit(text: string): number | undefined {
  const n = text.match(
    /(\d{1,5}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)명/,
  )?.[1];
  if (!n) return;
  const number =
    Number(n) ||
    [
      '',
      '한',
      '두',
      '세',
      '네',
      '다섯',
      '여섯',
      '일곱',
      '여덟',
      '아홉',
      '열',
    ].indexOf(n);
  return number > 0 && number <= 5000 ? number : undefined;
}

export function highlightReview(question: string): boolean {
  const text = compact(question);
  return (
    screeningReview(text) &&
    noteworthy.test(text) &&
    !/점수|점이|점미만|점초과|고득점|상위|하위|높은순|낮은순|평균|순위|동점/.test(
      text,
    )
  );
}

function namedMetric(token: string) {
  if (token.startsWith('ai') || token.startsWith('인공지능')) return 'AI';
  return token === '리소스활용' ? '리소스 활용' : token;
}

export function interpretSearch(
  question: string,
  positions: string[],
  records = false,
): Step | undefined {
  const text = compact(question);
  const from = searchSource(question);
  const sameScore = /동점(?:인|자끼리|자만|인사람)/.test(text);
  if (
    !records &&
    ((otherWork.test(text) && !sameScore) ||
      /제외|빼고|말고|아닌|아니라|몇퍼|비율|퍼센트|%|분포|이거나|또는|후보\d+|대상자로|이동(?!점)|합격시|처리|기준으로뽑|생성|만들어|평가해|알림|추천사유/.test(
        text,
      ))
  )
    return;
  const roles = positions.filter((p) => p && text.includes(compact(p)));
  if (
    !roles.length &&
    /백엔드|프론트|모바일|데이터엔지니어|디자인|디자이너|마케터/.test(text)
  )
    return;
  const role = roles.length === 1 ? roles[0] : undefined;
  const group =
    /직무별|직군별|포지션별/.test(text) ||
    (roles.length > 1 && /각각|별로|나눠/.test(text))
      ? '직무'
      : /전형별|단계별/.test(text)
        ? '전형'
        : /상태별|응시현황/.test(text)
          ? '상태'
          : '없음';
  const hasList =
    /명단|이름|누구|어떤사람|지원자목록/.test(text) &&
    !/명단(?:중|에서)|방금명단/.test(text);
  const isCount =
    /몇명|인원수?|몇사람|몇이나|총원|총합|몇이나|지원자수|몇이야/.test(text);
  const stats = /중앙값|중윗값|중위수/.test(text)
    ? /평균/.test(text)
      ? 'both'
      : 'median'
    : /평균/.test(text)
      ? 'mean'
      : isCount && group !== '없음'
        ? 'count'
        : undefined;
  const take = countLimit(text);
  const show = hasList
    ? 'list'
    : isCount ||
        stats === 'median' ||
        stats === 'both' ||
        (group !== '없음' && !take) ||
        (/평균/.test(text) && !/높|낮|잘본|못본|초과|이상|미만|이하/.test(text))
      ? 'summary'
      : 'list';
  const base = {
    from,
    role,
    roles: roles.length > 1 ? roles : undefined,
    group,
    show,
    take,
    stats,
    table: /표로|표형태/.test(text),
    listAll: hasList && /모든|전부|전원|전체|직무별|다보여/.test(text),
    ties: /동점.*(?:포함|전부|모두|같이)/.test(text),
  };
  const missedReview = screeningReview(text);
  const stage = missedReview
    ? '서류 탈락'
    : /불합격처리|불합격전형/.test(text)
      ? '불합격'
      : /면접/.test(text) && group !== '전형'
        ? '면접'
        : /처우협의/.test(text)
          ? '처우협의'
          : remained.test(text) ||
              /서류(?:전형|단계|스테이지|에있는)/.test(text)
            ? '서류'
            : /ai평가(?:전형|단계|스테이지|에있는)|^응시현황$/.test(text)
              ? 'AI 평가'
              : undefined;
  const state = /미응시|아직.{0,8}시작하지않|응시하지않/.test(text)
    ? '미응시'
    : /응시중/.test(text)
      ? '응시 중'
      : /초대전/.test(text)
        ? '초대 전'
        : /제출완료/.test(text)
          ? '제출 완료'
          : /채점완료/.test(text)
            ? '채점 완료'
            : undefined;
  const metricTokens = [
    ...text.matchAll(
      /서류|ai(?:활용|역량)?(?:평가|시험|테스트|점수)?|인공지능평가|결과물|소통|이해도|리소스활용|검증|설계/g,
    ),
  ];
  const metricAt = (pos: number) => {
    const token = metricTokens.findLast((t) => t.index < pos);
    if (token) return namedMetric(token[0]);
    return stage === '면접' ||
      stage === '처우협의' ||
      stage === 'AI 평가' ||
      state === '채점 완료'
      ? 'AI'
      : '서류';
  };
  const sorted = text.match(
    /(?:가장)?높|낮|상위|하위|고득점|내림차순|오름차순|점수순|잘본/,
  );
  const explicitSort = text.match(/높은순|낮은순|오름차순|내림차순|점수순/);
  const descending = (order: string) =>
    /낮|하위|오름/.test(order) ? 'low' : 'high';
  const paired = pairedScores(text);
  if (paired && !missedReview) {
    const strongest =
      paired.find(
        (c) => c.relative === 'above' || c.min != null || c.gt != null,
      ) ?? paired[1];
    return jobStep.parse({
      ...base,
      stage,
      state,
      conditions: paired,
      metric: explicitSort
        ? metricAt(explicitSort.index ?? text.length)
        : strongest.metric,
      order: explicitSort
        ? descending(explicitSort[0])
        : strongest.relative === 'below' ||
            strongest.max != null ||
            strongest.lt != null
          ? 'low'
          : 'high',
    });
  }
  const bounds = [
    ...text.matchAll(
      /(\d+(?:\.\d+)?)점?(이하|이상|초과|넘|미만|보다높|보다낮)/g,
    ),
  ];
  const conditions = bounds.flatMap(
    (m) => scoreCondition(metricAt(m.index), m[0]) ?? [],
  );
  if (records)
    return jobStep.parse({
      ...base,
      stage,
      state,
      conditions,
      metric: metricAt(text.length),
      order: sorted ? descending(sorted[0]) : 'none',
    });
  if (/(\d+)점/.test(text) && !conditions.length) return;
  if (sameScore && from === 'last')
    return jobStep.parse({
      ...base,
      tiedMetric: metricAt(text.indexOf('동점')),
      metric: metricAt(text.length),
      show: 'compare',
      take: undefined,
    });
  const highlight =
    noteworthy.test(text) && (missedReview || remained.test(text));
  if (
    !stage &&
    !state &&
    !conditions.length &&
    group === '없음' &&
    !sorted &&
    !(roles.length && from === 'last') &&
    !stats
  )
    return;
  if (!stage && missed.test(text)) return;
  if (
    !highlight &&
    !bounds.length &&
    metricTokens.length >= 2 &&
    high.test(text) &&
    low.test(text)
  )
    return;
  if (
    !isCount &&
    !hasList &&
    !/찾|알려|누구|보여|추려|남겨|필터|명단|목록|점수|몇|정렬|상위|하위|가장|순으로|현황|통계|인원|평균|중앙|동점|탈락자|서탈|눈에|검토|미응시/.test(
      text,
    ) &&
    !highlight
  )
    return;
  const metric = highlight
    ? '서류'
    : sorted
      ? metricAt(sorted.index ?? text.length)
      : (conditions.at(-1)?.metric ?? metricAt(text.length));
  const order = highlight ? 'high' : sorted ? descending(sorted[0]) : 'none';
  return jobStep.parse({
    ...base,
    stage,
    state,
    metric,
    conditions,
    order,
    take: take ?? (highlight && show === 'list' ? 5 : undefined),
  });
}
