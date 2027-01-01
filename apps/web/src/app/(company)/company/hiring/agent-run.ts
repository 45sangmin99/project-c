import { planBatch } from './agent-batch';
import { prepareGroupMail } from './agent-mail';
import { selectRanked, wantsSecondLook, secondLook } from './agent-screening';
import { openingAssessment } from './assessment-session';
import {
  requestProposal,
  reviseProposal,
} from '../../../../components/company/builder/request-proposal';
import { pipelineAnswer } from './agent-pipeline';
import {
  anonymizeResults,
  requestsPrivacy,
  withoutPrivacyRequest,
} from './agent-privacy';
import {
  actionRequest,
  boardRequest,
  memoRequest,
  requestedBoardAction,
} from './agent-actions';
import { addEvidence, profileFocus } from './agent-evidence';
import {
  screeningReview,
  searchSource,
  highlightReview,
  interpretSearch,
  countLimit,
} from './agent-intent';
import {
  findRecords,
  literalRecords,
  planRecords,
  needsRecords,
  normalizeRecordStep,
} from './agent-records';
import { jobPlan, jobStep, type Step } from '../../../../lib/hiring-plan';
import {
  offlineStep,
  reachedAssessment,
  runQuery,
  type Context,
  type Finding,
} from './agent-tools';
import type { HiringData } from '@project-c/contracts';
export type Turn = { question: string; results: Finding[]; error?: string };
const roles = {
  analysis: '분석',
  interview: '면접 질문',
  draft: '초안',
  advisor: '답변',
};
function mentionsName(text: string, name: string) {
  if (!name) return false;
  const start = text.indexOf(name);
  if (start < 0) return false;
  if (name.length >= 3) return true;
  const whole = new RegExp(
    '(?:^|[^\\p{L}0-9])' +
      name.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') +
      '(?=$|[^\\p{L}0-9]|님|씨|지원자|을|를|은|는|와|과|이랑)',
    'u',
  );
  return whole.test(text);
}
export async function runAgent(
  ctx: Context,
  job: HiringData['jobs'][number],
  org: string,
  question: string,
  turns: Turn[],
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<Finding[]> {
  const prior = turns.at(-1)?.results;
  const anonymous = requestsPrivacy(question, prior);
  const pipeline = pipelineAnswer(
    ctx,
    job,
    question,
    prior?.find((r) => r.pipeline)?.pipeline,
  );
  if (pipeline) return [{ ...pipeline, anonymous }];
  const scoped = {
    ...ctx,
    people: ctx.people.filter((p) => p.jobId === job.id),
  };
  const results = await respond(
    scoped,
    job,
    org,
    anonymous ? withoutPrivacyRequest(question) : question,
    turns,
    signal,
    progress,
  );
  return anonymous ? anonymizeResults(results, scoped) : results;
}

async function respond(
  ctx: Context,
  job: HiringData['jobs'][number],
  org: string,
  question: string,
  turns: Turn[],
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<Finding[]> {
  const boardHistory = turns.slice(
    turns.findLastIndex((t) =>
      t.results.some((r) => r.conversationOnly || r.pipeline),
    ) + 1,
  );
  // 대상을 못 찾은 직후의 대명사가 이전의 다른 지원자에게 연결되지 않게 한다.
  const lastResult = boardHistory
    .at(-1)
    ?.results.some((r) => r.ids.length || r.step.show !== 'text')
    ? boardHistory
        .flatMap((t) => t.results)
        .findLast(
          (r) => r.step.show !== 'text' && (r.ids.length > 0 || !r.text),
        )
    : undefined;
  const last = lastResult?.ids;
  const referenceQuestion = /메모/.test(question)
    ? question.replace(/[“‘"'][^”’"']+[”’"']/g, '')
    : question;
  const pairReference =
    /^(?:그|이|위|앞의|앞서본|방금본)?(?:두사람|두지원자|둘|두명)(?:한테|에게|의|이|은|을|다|을위한|중|씩|각각|비교)/.test(
      referenceQuestion.replace(/\s/g, ''),
    );
  const source = pairReference ? 'last' : searchSource(referenceQuestion);
  const positions = [
    ...new Set(ctx.people.flatMap((p) => (p.position ? [p.position] : []))),
  ];
  const request = question.replace(/\s/g, '');
  const url =
    '/api/company/recruiting/' + org + '/jobs/' + job.id + '/applicants';
  const contentSearch = needsRecords(question);
  const profileRequest =
    /경력|경험|프로젝트|포트폴리오|지원서내용/.test(request) &&
    /확인|비교|성과|보여|알려/.test(request);
  const ordinal = referenceQuestion
    .replace(/\s/g, '')
    .match(/(첫|두|세|네|다섯|\d+)번째/);
  const index = ordinal
    ? ['첫', '두', '세', '네', '다섯'].indexOf(ordinal[1])
    : undefined;
  const offset = index != null && index < 0 ? Number(ordinal?.[1]) - 1 : index;
  const named = ctx.people.filter((p) => mentionsName(question, p.name));
  const role = positions.find((r) => request.includes(r.replace(/\s/g, '')));
  function explain(text: string): Finding[] {
    return [
      {
        step: jobStep.parse({ show: 'text' }),
        text,
        summary: text,
        details: [],
        ids: [],
      },
    ];
  }
  // 지원서 열기는 모델에 명단이나 원문을 보내지 않고 보드에서 처리한다.
  const document = request.match(
    /(?:이력서?|지원서)(?:원문|원본)?(?:을|를)?(?:좀)?(?:띄워|열어|보여)(?:봐|줘|주세요|줘요|봐요|줄래)?[.!?？]*$/,
  );
  if (document) {
    const prefix = request.slice(0, document.index).replace(/의$/, '');
    const reference =
      /^(?:(?:그|이|해당|선택한|선택된|방금본|(?:첫|두|세|네|다섯|\d+)번째)(?:사람|분|지원자)?)?$/.test(
        prefix,
      );
    const target = (role ? prefix.replace(role.replace(/\s/g, ''), '') : prefix)
      .replace(/^지원자/, '')
      .replace(/(?:지원자|님|씨)$/, '');
    const matches = ctx.people.filter(
      (p) =>
        p.name.replace(/\s/g, '') === target && (!role || p.position === role),
    );
    if (
      reference ||
      matches.length ||
      (/^[가-힣]{2,5}$/.test(target) &&
        !/평가|발송|변경|전형|면접|전체|메일|접속|이동|제출|수정/.test(target))
    ) {
      if (!matches.length && !reference)
        return explain('이 공고에서 해당 이름의 지원자를 찾지 못했습니다.');
      if (!matches.length) {
        const ids = source === 'selected' ? [...ctx.selected] : last;
        const id = offset == null ? ids?.length === 1 && ids[0] : ids?.[offset];
        const person = id && ctx.people.find((p) => p.id === id);
        if (!person)
          return explain('지원서를 열 지원자의 이름이나 순서를 알려 주세요.');
        matches.push(person);
      }
      return [
        {
          step: jobStep.parse({ show: 'list' }),
          openApplication: true,
          summary:
            matches.length === 1
              ? ''
              : '동명이인이 있습니다. 지원자를 선택해 주세요.',
          ids: matches.map((p) => p.id),
          details: matches.map((p) => ({
            id: p.id,
            label: [p.position, p.stage, '#' + p.id.slice(0, 8)]
              .filter(Boolean)
              .join(' · '),
          })),
        },
      ];
    }
  }
  const batch = planBatch(question, ctx);
  if (batch) {
    if (typeof batch === 'string') return explain(batch);
    if (job.closed || job.stages[0] !== '서류' || job.stages[1] !== 'AI 평가')
      return explain('현재 공고에서는 서류에서 AI 평가로 이동할 수 없어요.');
    return [batch];
  }
  const ranked = selectRanked(request, ctx, role);
  if (ranked) return typeof ranked === 'string' ? explain(ranked) : [ranked];
  if (!named.length && wantsSecondLook(request)) {
    progress('지원서에서 문제를 해결한 경험을 확인하고 있어요.');
    return [await secondLook(ctx, url, signal, source, lastResult, role)];
  }
  const aliases = new Map<string, string>();
  const names = Array.from(
    new Set(ctx.people.map((p) => p.name).filter(Boolean)),
  ).sort((a, b) => b.length - a.length);
  function mask(text: string) {
    let clean = text
      .replace(/[\w.+-]+@[\w.-]+/g, '[이메일]')
      .replace(/01\d[- ]?\d{3,4}[- ]?\d{4}/g, '[전화번호]');
    for (const name of names)
      if (mentionsName(clean, name)) {
        let alias = Array.from(aliases).find(([, n]) => n === name)?.[0];
        if (!alias) {
          alias = '후보' + (aliases.size + 1);
          aliases.set(alias, name);
        }
        clean = clean.replaceAll(name, alias);
      }
    return clean;
  }
  const prompt = mask(question).slice(0, 2000);
  const mail = prepareGroupMail(request, ctx, source, lastResult, job.title);
  if (typeof mail === 'string') return explain(mail);
  if (mail) {
    if (mail.mailDraft && mail.step.brief) {
      progress('수신자 조건을 확인하고 메일 초안을 작성하고 있어요.');
      try {
        const { answer } = await call(
          'specialist',
          { 공고: job.title },
          'draft',
          '지원자에게 보낼 이메일을 작성하세요. 첫 줄은 제목만, 다음 줄부터는 인사로 시작하는 본문만 적으세요. 작성 과정 설명, 전형 결과, 미확정 링크나 일정을 넣지 마세요. 목적은 ' +
            mask(mail.step.brief),
        );
        const [first, ...rest] = String(answer ?? '')
          .trim()
          .split(/\r?\n/);
        const subject = first
          .replace(/^제목\s*[:：]\s*/, '')
          .trim()
          .slice(0, 140);
        const body = rest.join('\n').trim();
        if (
          !subject ||
          !body ||
          !body.startsWith('안녕') ||
          /통과|합격|탈락|https?:\/\//.test(body)
        )
          throw Error('draft');
        mail.mailDraft = { subject, body };
      } catch (e) {
        if (signal.aborted) throw e;
        mail.summary +=
          ' 요청한 문구를 자동으로 작성하지 못했어요. 본문을 직접 입력해 주세요.';
        mail.mailDraft = { subject: job.title + ' · 채용 안내', body: '' };
      }
    }
    return [mail];
  }
  const proposalSubject = /문제|실무과제|평가과제|시험과제|과제|출제/.test(
    request,
  );
  const lastDraft =
    boardHistory.at(-1)?.results.find((r) => r.draft)?.draft ??
    (proposalSubject
      ? boardHistory.flatMap((t) => t.results).findLast((r) => r.draft)?.draft
      : undefined);
  const selectingPeople =
    /선택|체크|골라|뽑아/.test(request) &&
    /서류|지원자|명단|\d+(?:명|등|위)/.test(request);
  const editProblem =
    !selectingPeople &&
    !!lastDraft &&
    /수정|바꿔|바꾸|고쳐|줄여|늘려|변경|다시만들|조정|추가해/.test(request) &&
    !/메일|안내|전형|메모|명단|배정|초대|채용공고/.test(request);
  const createProblem =
    !selectingPeople &&
    (proposalSubject ||
      /(?:실무|역량|직무|신입|코딩|ai)평가(?:를|좀|하나|만들|생성|설계)/i.test(
        request,
      )) &&
    /출제해|출제하|출제부탁|만들어|만들자|만들기|만들고|생성|설계해|내줘|내봐|내줄|짜줘/.test(
      request,
    ) &&
    !/면접질문|꼬리질문|메일|평가표|메모|안내문|응시링크|채점결과|만들지마|생성하지마|만드는법/.test(
      request,
    );
  async function makeProposal(revise: boolean): Promise<Finding[]> {
    if (!job.idealCandidate.trim())
      return explain('먼저 공고에 인재상을 입력해 주세요.');
    progress('Raon에서 문제와 채점 기준을 만들고 있어요');
    try {
      const draft =
        revise && lastDraft
          ? await reviseProposal(
              lastDraft,
              lastDraft.problems[0],
              prompt,
              signal,
            )
          : await requestProposal(openingAssessment(job), signal, prompt);
      const problem = draft.problems[0];
      const [result] = explain(
        [
          problem.title,
          problem.scenario,
          problem.estimatedMinutes +
            '분 · 자료 ' +
            problem.resources.length +
            '개 · ' +
            draft.focusSkills.join(' · '),
        ].join('\n\n'),
      );
      result.draft = draft;
      return [result];
    } catch (e) {
      if (signal.aborted) throw e;
      return explain(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : 'Raon에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    }
  }
  if (!named.length && (createProblem || editProblem) && !/메모/.test(request))
    return makeProposal(editProblem);
  const supplied =
    /가상(?:의|지원|정보|자료|인물|후보|사례|데이터)|대화(?:안)?에서만|(?:아래|다음|제공한|적어준|입력한|이)(?:내용|조건|정보|자료|지원자|후보)(?:만|를바탕|를근거|로만)/.test(
      request,
    );
  const backToBoard =
    /실제(?:명단|보드|공고|지원자)|(?:현재|우리|이)공고|(?:채용)?보드에서|새로검색|대화종료|가정그만/.test(
      request,
    );
  const priorDiscussion = turns.at(-1)?.results.some((r) => r.conversationOnly);
  if (
    supplied ||
    (priorDiscussion &&
      !backToBoard &&
      (!named.length ||
        named.every((p) =>
          turns.some(
            (t) =>
              t.results.some((r) => r.conversationOnly) &&
              t.question.includes(p.name),
          ),
        )))
  ) {
    const start =
      turns.findLastIndex((t) => !t.results.some((r) => r.conversationOnly)) +
      1;
    const dialog = turns
      .slice(start)
      .slice(-8)
      .map((t) => ({
        question: mask(t.question).slice(0, 2000),
        answer: mask(t.results[0]?.text ?? '').slice(0, 4000),
      }));
    progress('전달받은 자료를 확인하고 있어요');
    try {
      const response = await fetch('/api/company/model', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal,
        body: JSON.stringify({
          mode: 'discussion',
          org,
          question: prompt,
          history: dialog,
        }),
      });
      if (!response.ok) throw Error('model');
      const { answer } = await response.json();
      if (typeof answer !== 'string' || !answer.trim()) throw Error('answer');
      const [r] = explain(
        answer.trim().replace(/후보\d+/g, (key) => aliases.get(key) ?? key),
      );
      r.conversationOnly = true;
      return [r];
    } catch (e) {
      if (signal.aborted) throw e;
      const [r] = explain(
        '전달받은 자료를 검토하지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
      r.conversationOnly = true;
      return [r];
    }
  }
  const memo = memoRequest(
    question,
    ctx,
    source,
    offset == null ? last : last?.slice(offset, offset + 1),
  );
  if (memo) return typeof memo === 'string' ? explain(memo) : [memo];
  const board = boardRequest(request, ctx, named, source, lastResult);
  if (board) return typeof board === 'string' ? explain(board) : [board];
  const action = actionRequest(
    request,
    ctx,
    job,
    named,
    source,
    offset == null ? last : last?.slice(offset, offset + 1),
    !!lastResult?.boardSelection,
  );
  if (action) return typeof action === 'string' ? explain(action) : [action];
  if (/지원자.{0,4}(어떻게찾|찾는법|검색하는법|검색방법)/.test(request))
    return explain(
      '지원자 이름이나 확인할 조건을 입력해 주세요. 결과에서 이름을 누르면 지원서와 평가 기록이 열려요.',
    );
  // 직전 개인 평가에 대한 정정·후속 질문은 같은 공고의 같은 지원자에게만 연결한다.
  const correction =
    /^(?:아니|그게|뭔소리|뭐라는|뭔말|무슨말|다시말|다시설명|요점만|결론만|그래서|어땠냐|평가를?하라고|제대로평가|총평|한줄평)/.test(
      request,
    );
  const followUp =
    !named.length &&
    !role &&
    source !== 'selected' &&
    offset == null &&
    !pairReference &&
    !/전체|전원|다른|공고|중에서|명단|상위|하위|찾아|누구|몇명|평균|이상|이하|지원자들|서류|비교|분포|목록|유형별|직무별|합격|탈락|옮겨|이동|보내|메일|초대/.test(
      request,
    ) &&
    (correction ||
      /^(?:그럼|그사람|이사람|그분|방금본|이분|얘|이친구|그지원자|이지원자|좀|더|다시|제대로|결국)*(?:ai평가|평가|잘했|잘한|약점|단점|장점|강점|아쉬|점수|근거|이유|왜|한계|총평|검증|설계|프롬프트|어때|어땠|어떰|부족|판단|미흡|무엇을놓|뭘놓|면접에서)/i.test(
        request,
      ));
  const subject = followUp ? lastResult?.assessmentSubject : undefined;
  if (subject && !ctx.people.some((p) => p.id === subject))
    return explain('이 공고에서 직전에 확인한 지원자를 찾지 못했습니다.');
  if (
    !subject &&
    !named.length &&
    /^(?:뭔소리|뭐라는|무슨말이|뭔말이|어땠냐고|평가를?하라고)/.test(request) &&
    !/전체|명단|찾아|몇명/.test(request)
  )
    return explain('누구의 평가를 다시 볼까요? 지원자 이름을 알려 주세요.');
  const decisionReview =
    /합불|합격여부|합격시킬까|통과시킬까|뽑을까|(?:불?합격|탈락|통과)(?:을|으로)?추천/.test(
      request,
    ) && !/메일|문구|안내|초안|메모|명단|목록/.test(request);
  const individual = question
    .trim()
    .match(
      /^(?:지원자\s*)?([가-힣]{2,5}?)(?:\s*(?:님|씨|지원자))?(?:을|를|에\s*대해)?\s*(?:판단|검토|평가|분석|찾아|보여|어떰|어때|어떤가|어떤지|합불|합격여부|합격추천|불합격추천)/,
    );
  const reviewRequest =
    /판단|검토|분석|평가해|평가하기|어떤사람|어때|어떰|어떤가|어떻|어떤지|어땠|괜찮|장단점|강점|약점|총평|한줄평|지원서|점수확인|무슨일|어떤일|뭘했|뭐했|맡은일|무슨경험|프로젝트|경력|보유기술|한일|검증했/.test(
      request,
    );
  if (
    !named.length &&
    !contentSearch &&
    !subject &&
    individual &&
    !/^(전체|모든|선택|지원자|서류|면접|직무|다시|이전|이사람|채점|결과|응시자|상위|탈락|합격|불합격|문제|과제|우리|이번|지금|현재|공고|채용|오늘|하는|어떤|전형|채용공고)/.test(
      individual[1],
    ) &&
    !role &&
    source === 'all'
  ) {
    return explain('이 공고에서 해당 이름의 지원자를 찾지 못했습니다.');
  }
  const focus: ReturnType<typeof profileFocus> = decisionReview
    ? { decisionReview: true, sections: ['project'], interview: 0 }
    : profileFocus(subject ? 'AI 평가 ' + question : question);
  if (subject && correction && focus?.assessment === 'report')
    focus.brief = true;
  const refersToPeople =
    !!subject ||
    source === 'selected' ||
    offset != null ||
    pairReference ||
    /(?:그|이|해당|위)분|(?:그|이|해당|위)사람|(?:그|이|해당|위)지원자|그들|이들|방금(?:본|말한)/.test(
      request,
    );
  const specific =
    focus &&
    refersToPeople &&
    !/중(?:에서)?|상위|하위|조건|몇명|직무별|찾아|있어|골라|점이상|점미만/.test(
      request,
    );
  const ids = subject
    ? [subject]
    : source === 'selected'
      ? [...ctx.selected]
      : last;
  if (
    specific &&
    !named.length &&
    offset == null &&
    ids &&
    ids.length > 1 &&
    /^(?:그|이|해당)(?:사람|지원자|분)(?!들)/.test(request)
  )
    return explain(
      '앞선 명단에 여러 명이 있어요. 확인할 사람의 이름이나 순서를 알려 주세요.',
    );
  if (!named.length && specific && pairReference && ids?.length !== 2)
    return explain('비교할 두 사람을 선택하거나 이름을 알려 주세요.');
  const referenced = offset == null ? ids : ids?.slice(offset, offset + 1);
  const byId = new Map(ctx.people.map((p) => [p.id, p]));
  const targetPeople = named.length
    ? named
    : subject || specific
      ? (referenced ?? []).flatMap((id) => byId.get(id) ?? [])
      : [];
  if (!named.length && specific && !targetPeople.length)
    return explain('확인할 지원자를 보드에서 선택하거나 이름을 알려 주세요.');
  if (targetPeople.length) {
    const matches = role
      ? targetPeople.filter((p) => p.position === role)
      : targetPeople;
    if (!matches.length)
      return explain('해당 직무에 일치하는 지원자가 없습니다.');
    const duplicate =
      !!named.length &&
      new Set(matches.map((p) => p.name)).size < matches.length;
    if (
      duplicate ||
      !!subject ||
      decisionReview ||
      (focus &&
        (!/점수|점이상|점미만|점이하|점초과|높은순|낮은순|평균|합격해|넘겨|보내/.test(
          request,
        ) ||
          focus.interview > 0)) ||
      (reviewRequest && !/메일|초안|면접질문|이동|발송|CSV/i.test(request))
    ) {
      const scoped = { ...ctx, people: matches };
      const result = runQuery(
        jobStep.parse({ show: matches.length === 1 ? 'list' : 'compare' }),
        scoped,
        undefined,
        undefined,
        new Map(),
      );
      result.reply = undefined;
      result.summary = duplicate
        ? '동명이인이 있습니다. 지원자 카드를 선택해 주세요.'
        : matches.length === 1
          ? ''
          : matches.length + '명 비교';
      if (duplicate) {
        for (const row of result.details)
          row.label += ' · #' + row.id.slice(0, 8);
        return [result];
      }
      progress('지원자 기록 확인 중');
      await addEvidence(
        result,
        scoped,
        url,
        signal,
        true,
        true,
        question,
        focus,
      );
      if (focus) {
        if (focus.assessment && matches.length === 1)
          result.assessmentSubject = matches[0].id;
        if (focus.interview)
          result.summary =
            matches.length === 1
              ? '면접 질문'
              : matches.length + '명 · 면접 질문';
        for (const row of result.details) {
          const person = byId.get(row.id);
          row.label = [
            person?.position,
            focus.assessment ? 'AI 평가' : '지원서',
          ]
            .filter(Boolean)
            .join(' · ');
        }
      }
      return [result];
    }
    // An omitted model filter must never expand a named request to the entire opening.
    ctx = { ...ctx, people: matches };
  }
  if (
    role &&
    lastResult?.step.role &&
    /바꿔|바꾸|전환|대신|말고|이번엔|이번에는/.test(request) &&
    !/점|상위|하위|명단|처리|합격|이동|면접|초안|비교|분석/.test(request)
  ) {
    const previous = lastResult.step;
    const switched = jobStep.parse({
      ...previous,
      role,
      roles: undefined,
      writer: undefined,
      action: 'none',
      show: 'list',
    });
    const switchedRecords = switched.records;
    let searchContext = ctx;
    if (switchedRecords) {
      try {
        searchContext = {
          ...ctx,
          records: await findRecords(switchedRecords, ctx, url, signal),
        };
      } catch (e) {
        if (signal.aborted) throw e;
        return explain(
          '기록 검색을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.',
        );
      }
    }
    const result = runQuery(
      switched,
      searchContext,
      lastResult.sourceIds,
      undefined,
      new Map(),
    );
    if (switchedRecords) await addEvidence(result, ctx, url, signal, false);
    return [result];
  }
  if (/다른직무|다른직군/.test(request) && !role) {
    const others = positions.filter((r) => r !== lastResult?.step.role);
    return explain(
      others.length
        ? '어떤 직무를 볼까요? ' + others.join(', ') + ' 중에서 골라 주세요.'
        : '이 공고에 다른 직무가 없습니다.',
    );
  }
  if (
    profileRequest &&
    !contentSearch &&
    !named.length &&
    !ctx.selected.size &&
    (!last?.length || last.length > 5) &&
    offset == null &&
    /지원자의|두지원자|두사람/.test(request)
  ) {
    return explain('확인할 지원자를 보드에서 선택하거나 이름을 알려 주세요.');
  }
  if (
    offset != null &&
    source === 'last' &&
    (offset < 0 || offset >= (last?.length ?? 0))
  )
    return explain(
      '비교할 명단이 없어요. 먼저 지원자를 선택하거나 이름을 알려 주세요.',
    );
  const target =
    offset != null && source === 'last'
      ? last?.slice(offset, offset + 1)
      : last;

  const history = boardHistory
    .slice(-4)
    .map((t) => [
      mask(t.question).slice(0, 450),
      ...t.results.map((f) => mask(f.text || f.summary).slice(0, 450)),
    ]);
  const meta = {
    공고: job.title,
    전형: job.stages,
    직무: positions.slice(0, 40),
    AI평가진행: reachedAssessment(ctx),
    편집할문제: lastDraft?.problems[0]?.title,
    이전대화: source === 'all' ? [] : history,
    현재선택: { from: 'selected', 인원: ctx.selected.size },
    직전결과: lastResult && {
      from: 'last',
      작업: lastResult.boardSelection
        ? '보드 선택'
        : lastResult.previewAction
          ? '변경 전 확인'
          : '조회',
      인원: lastResult.ids.length,
    },
  };
  async function call(
    mode: 'delegate' | 'specialist',
    context: object,
    writer?: Step['writer'],
    task = prompt,
  ) {
    const response = await fetch('/api/company/model', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        mode,
        writer,
        org,
        question: task,
        context: JSON.stringify(context).slice(0, 16000),
      }),
    });
    if (!response.ok) throw Error(response.status === 429 ? 'limit' : 'model');
    return response.json();
  }
  progress('요청을 나누고 있어요');
  const lookingForRecords = contentSearch && !named.length;
  const highlight =
    !lookingForRecords &&
    !named.length &&
    highlightReview(question) &&
    ctx.people.some((p) => p.hasProfile !== undefined || !!p.email);
  const quick =
    named.length || lookingForRecords
      ? undefined
      : offlineStep(prompt, positions);
  const editDraft =
    /초안|문구|안내문|메일/.test(request) &&
    /줄여|수정|다듬|바꿔/.test(request);
  const quotedSentence =
    editDraft &&
    /(?:한|1)문장/.test(request) &&
    /포함|그대로|넣어/.test(request)
      ? question.match(/[“"‘']([^”"’'\n.!?]+(?:요|다)[.!?]?)[”"’']/)?.[1]
      : undefined;
  const draftRequest =
    editDraft ||
    (source === 'last' &&
      /안내|초안|메일/.test(request) &&
      /작성|써줘|만들어/.test(request));
  const interview =
    /면접질문|꼬리질문/.test(request) &&
    !/비교|상위|점수|찾아|선정/.test(request);
  const inspect =
    !lookingForRecords &&
    (profileRequest || reviewRequest) &&
    (offset != null ||
      named.length > 0 ||
      source === 'selected' ||
      source === 'last' ||
      (!!last?.length &&
        last.length <= 5 &&
        /두사람|두지원자|둘의|둘다|각자|각각의/.test(request)));
  let steps: Step[];
  if (quick) steps = [quick];
  else if (draftRequest)
    steps = [
      jobStep.parse({
        from: lastResult ? 'last' : 'all',
        state: editDraft ? undefined : lastResult?.step.state,
        show: 'text',
        writer: 'draft',
      }),
    ];
  else if (inspect && !interview)
    steps = [
      jobStep.parse({
        from: named.length
          ? 'all'
          : ctx.selected.size && source !== 'last'
            ? 'selected'
            : 'last',
        who: named.length === 1 ? named[0].name : undefined,
        show: 'compare',
      }),
    ];
  else if (interview)
    steps = [
      jobStep.parse({ show: 'text', from: source, role, writer: 'interview' }),
    ];
  else
    try {
      if (
        lookingForRecords &&
        !/내보내|선택해|csv|엑셀|면접질문|메모해|메모남|옮겨|이동시|합격시|발송|초대해|작성해|메일/i.test(
          request,
        )
      ) {
        const records = await planRecords(prompt, org, positions, signal);
        if (!records)
          return explain('기록에서 확인할 업무 내용이나 경험을 알려 주세요.');
        const scope =
          interpretSearch(prompt, positions, true) ??
          jobStep.parse({ from: source, role });
        steps = [{ ...scope, records }];
      } else {
        steps = jobPlan.parse(await call('delegate', meta)).steps;
      }
    } catch (e) {
      if (signal.aborted) throw e;
      const fallback = lookingForRecords && literalRecords(prompt);
      if (!fallback)
        return explain(
          e instanceof Error && e.message === 'limit'
            ? '요청이 몰려 있어요. 잠시 후 다시 시도해 주세요.'
            : '요청을 해석하지 못했어요. 잠시 후 다시 시도해 주세요.',
        );
      steps = [jobStep.parse({ from: source, role, records: fallback })];
    }
  if (lookingForRecords && !steps.some((s) => s.records)) {
    const fallback = literalRecords(prompt);
    if (!fallback)
      return explain(
        '기록에서 확인할 경험이나 업무 내용을 구체적으로 알려 주세요.',
      );
    steps[0].records = fallback;
  }
  if (
    highlight &&
    steps.length === 1 &&
    !steps[0].records &&
    steps[0].action === 'none' &&
    steps[0].show !== 'summary'
  ) {
    const step = steps[0];
    step.records = { source: '서류', terms: [], evidence: 'measured' };
    step.take = countLimit(request) ?? 5;
    step.writer = undefined;
    step.show = 'list';
    step.order = 'high';
    step.metric = '서류';
    step.stats = 'count';
  }
  let previous: string[] | undefined;
  const results: Finding[] = [];
  for (const step of steps) {
    if (step.proposal) {
      // 모델이 명단 작업을 출제로 오인해도 문제 생성 API를 호출하지 않는다.
      if (
        selectingPeople ||
        (!proposalSubject && !/시험|테스트|평가문항|평가설계/.test(request))
      )
        return explain(
          '요청에서 처리할 대상을 확인하지 못했어요. 전형과 조건을 알려 주세요.',
        );
      if (named.length)
        return explain('개인 정보 없이 공고와 직무를 기준으로 요청해 주세요.');
      if (step.proposal === 'revise' && !lastDraft)
        return explain(
          '이 대화에 수정할 문제가 없어요. 먼저 문제를 생성해 주세요.',
        );
      results.push(...(await makeProposal(step.proposal === 'revise')));
      continue;
    }
    // 단순 조회를 상태 변경 요청으로 해석한 경우에는 작업 버튼도 만들지 않는다.
    if (
      ['move', 'interview', 'reject', 'accept', 'invite'].includes(
        step.action,
      ) &&
      (!/처리|시켜|시키|변경|옮|이동|넘기|넘겨|올려|보내|보낼|진행|전환|확정|추가|초대|배정|발송|선정|통과해|합격해/.test(
        request,
      ) ||
        /하지마|하지말|하지않|보류|취소|여부|어때|어떰|기준|안내문|초안/.test(
          request,
        ))
    )
      step.action = 'none';
    if (!previous) {
      if (source !== 'all' || step.from === 'previous') step.from = source;
      if (
        !quick &&
        !draftRequest &&
        !inspect &&
        source === 'all' &&
        step.from === 'last'
      )
        step.from = 'all';
      if (!quick && !named.length && !step.stage && role && !step.role)
        step.role = role;
      if (screeningReview(question) && step.action !== 'reject')
        step.stage = '서류 탈락';
    }
    if (
      !previous &&
      step.metric === '서류' &&
      /AI\s*평가|채점\s*완료/i.test(question) &&
      !/서류/.test(question) &&
      (step.order !== 'none' ||
        step.show === 'compare' ||
        step.show === 'summary')
    )
      step.metric = 'AI';
    if (steps.length === 1 && !step.take) {
      const limit = question.match(/(\d{1,4})\s*명(?:만|씩|을|의|까지|\s|$)/);
      if (limit && Number(limit[1]) > 0 && Number(limit[1]) <= 5000)
        step.take = Number(limit[1]);
    }
    if (
      step.from === 'last' &&
      !/상위|하위|높은|낮은|점수순/.test(question) &&
      step.take
    )
      step.order = 'none';
    if (
      step.from === 'last' &&
      !/서류|채점|ai|소통|설계|이해도|검증|결과물|리소스/i.test(question)
    )
      step.metric =
        turns.flatMap((t) => t.results).findLast((r) => r.ids === last)?.step
          .metric ?? step.metric;
    let queryContext = ctx;
    if (step.records) {
      if (!highlight) {
        normalizeRecordStep(step, question);
        step.take = countLimit(request);
      }
      if (!step.take && !/전부|모두|전체|전원/.test(request))
        step.listAll = false;
      progress(step.records.source + ' 기록 확인 중');
      try {
        queryContext = {
          ...ctx,
          records: await findRecords(step.records, ctx, url, signal),
        };
      } catch (e) {
        if (signal.aborted) throw e;
        return explain(
          '기록 검색을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.',
        );
      }
    }
    const result = runQuery(step, queryContext, target, previous, aliases);
    if (steps.length === 1) {
      const explicit = requestedBoardAction(request, result);
      if (explicit) return [explicit];
    }
    if (step.records && step.show !== 'summary' && step.show !== 'text') {
      await addEvidence(result, ctx, url, signal, false);
    }
    previous = result.ids;
    results.push(result);
  }
  const work = results.filter((f) => f.step.writer);
  if (work.length)
    progress(
      [...new Set(work.map((r) => roles[r.step.writer!]))].join(' · ') +
        ' 작성 중',
    );
  await Promise.all(
    work.map(async (f) => {
      const { step } = f;
      if (
        !f.ids.length &&
        (step.from !== 'all' ||
          step.who ||
          step.stage ||
          step.role ||
          step.state ||
          step.records) &&
        step.writer !== 'draft'
      ) {
        f.text = f.summary;
        return;
      }
      if (step.writer === 'draft' && step.from !== 'all' && !f.ids.length)
        f.summary = '대상 0명';
      if (step.writer === 'draft' && quotedSentence) {
        f.text = quotedSentence.replace(/([^.!?])$/, '$1.');
        return;
      }
      try {
        const labels = new Map<string, string>();
        const sample = (
          step.writer === 'draft' || f.ids.length > 10
            ? []
            : f.details.slice(0, 10)
        ).map((d, i) => {
          const alias = '지원자' + (i + 1);
          const p = ctx.people.find((p) => p.id === d.id)!;
          labels.set(alias, p.name);
          return [alias, mask(d.label)];
        });
        const task =
          work.length > 1 || results.length > 1 ? step.brief || prompt : prompt;
        const letter = step.writer === 'draft' && !!step.state;
        const deadlines = new Set(f.ids.map((id) => ctx.entries.get(id)?.end));
        const deadline =
          letter && deadlines.size === 1
            ? deadlines.values().next().value
            : undefined;
        const { answer } = await call(
          'specialist',
          {
            과제: step.brief,
            공고: job.title,
            집계:
              step.writer === 'draft'
                ? undefined
                : mask(f.summary).slice(0, 2000),
            대상: step.state,
            응시마감: deadline
              ? new Date(deadline).toLocaleString('ko-KR', {
                  timeZone: 'Asia/Seoul',
                }) + ' (한국 시간)'
              : undefined,
            참고명단_최대10명: sample,
            관련조회:
              step.writer !== 'analysis'
                ? undefined
                : results
                    .filter((x) => x !== f)
                    .map((x) => mask(x.summary).slice(0, 500)),
            설명: letter ? undefined : job.description.slice(0, 2700),
            인재상: letter ? undefined : job.idealCandidate,
            이전대화:
              letter || (!editDraft && step.from === 'all')
                ? undefined
                : history.slice(-2),
          },
          step.writer,
          task,
        );
        if (typeof answer !== 'string' || !answer.trim()) throw Error();
        f.text = answer
          .replace(/^#{1,5}\s*/gm, '')
          .replaceAll('**', '')
          .replace(
            /지원자\s*\d+|후보\d+/g,
            (key) =>
              labels.get(key.replace(/\s/g, '')) ?? aliases.get(key) ?? key,
          );
        if (
          letter &&
          step.state === '미응시' &&
          /아래\s*링크|제공.{0,10}(없|불가)|https?:\/\//.test(f.text ?? '')
        ) {
          const until = deadline
            ? new Date(deadline).toLocaleString('ko-KR', {
                timeZone: 'Asia/Seoul',
              }) + ' (한국 시간)'
            : '[응시 마감일]';
          f.text =
            job.title +
            ' AI 평가 안내\n\n안녕하세요. 아직 AI 평가를 시작하지 않으셔서 안내드립니다. 이전에 보내드린 초대 메일의 링크로 접속해 ' +
            until +
            '까지 평가를 완료해 주세요. 초대 메일을 찾기 어려우시면 이 메일로 회신해 주세요. 감사합니다.';
        }
      } catch {
        f.text = '글을 작성하지 못했어요. 잠시 후 다시 요청해 주세요.';
      }
    }),
  );
  if (signal.aborted) throw Error('cancelled');
  if (results.length > 1 && /메일/.test(request)) {
    for (const item of results) {
      if (
        item.step.writer !== 'draft' ||
        item.step.from !== 'previous' ||
        !item.ids.length ||
        !item.text ||
        item.text.startsWith('글을 작성하지 못')
      )
        continue;
      const prepared = prepareGroupMail(
        '이사람들에게메일작성',
        ctx,
        'last',
        item,
        job.title,
      );
      if (prepared && typeof prepared !== 'string' && prepared.mailDraft) {
        item.mail = true;
        item.summary = prepared.summary;
        item.mailDraft = {
          subject: job.title + ' · 채용 안내',
          body: item.text,
        };
      }
    }
  }
  const shortlist = results.find(
    (r) =>
      !r.step.records &&
      r.step.show !== 'summary' &&
      r.step.show !== 'text' &&
      (inspect ||
        ['서류 탈락', '불합격'].includes(r.step.stage ?? '') ||
        (r.step.stage === '서류' && r.step.order === 'high') ||
        (r.step.from === 'last' && lastResult?.step.stage === '서류 탈락')),
  );
  if (shortlist)
    await addEvidence(
      shortlist,
      ctx,
      url,
      signal,
      !!inspect,
      !!inspect && shortlist.ids.length === 1,
      question,
    );
  return results;
}
