import { applicationSections } from '@project-c/contracts';
import { localSections, matchedExcerpts } from './agent-records';
import type { HiringReport } from '@project-c/contracts';
import { grade, rubric } from './screening-rubric';
import { z } from 'zod';
import type { Context, Finding } from './agent-tools';

const application = z.object({
  profile: z.object({
    rows: z.array(
      z.object({
        title: z.string(),
        body: z.string(),
        points: z.number(),
        reason: z.string(),
        label: z.string().optional(),
      }),
    ),
  }),
});
type Section = z.infer<typeof application>['profile']['rows'][number];

const plainApplication = z.object({
  profile: z.unknown().optional(),
  applicationText: z.string().trim().max(12000).nullish(),
});
function plainEvidence(text: string, question: string, review: boolean) {
  // 일반 지원서는 구조화된 평가표가 없다. 내용과 직접 연결되는 원문만 추린다.
  const terms =
    question.toLowerCase().match(/[a-z][a-z\d.+#-]+|[가-힣]{2,}/g) ?? [];
  const sentences = text
    .replace(/[\w.+-]+@[\w.-]+/g, '')
    .replace(/01\d[- ]?\d{3,4}[- ]?\d{4}/g, '')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 4);
  const ordered = sentences
    .map((line, index) => ({
      line,
      index,
      weight:
        terms.filter((t) => line.toLowerCase().includes(t)).length * 4 +
        (/개선|단축|줄였|줄이|절감|향상|증가|감소|도입|설계|담당|구현|구축|운영|검증|배포|기여/.test(
          line,
        )
          ? 2
          : 0) +
        (/\d\s*(?:%|분|초|배|회|건|시간)/.test(line) ? 2 : 0),
    }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  const selected = ordered.filter((r) => r.weight > 0).slice(0, review ? 2 : 1);
  if (!selected.length && ordered.length) selected.push(ordered[0]);
  return selected
    .sort((a, b) => a.index - b.index)
    .map(({ line }) => (line.length > 250 ? line.slice(0, 247) + '…' : line));
}

function excerpts(sections: Section[], review: boolean): string[] {
  const project = sections.find((s) => /프로젝트|포트폴리오/.test(s.title));
  const experience = sections.find((s) => /경험|경력/.test(s.title));
  const tools = sections.find((s) => /도구|기술/.test(s.title));
  if (review)
    return [experience?.body, project?.body, tools?.label].filter(
      (s): s is string => !!s,
    );
  const outcome = project?.body
    .split(/(?<=[.!?])\s+/)
    .find((s) => /\d/.test(s));
  const best = sections.toSorted((a, b) => b.points - a.points)[0];
  return [
    outcome,
    experience?.body,
    project?.body.split(/(?<=[.!?])\s+/)[0],
    best?.reason,
    tools?.reason,
  ].filter((s): s is string => !!s);
}

function applicationReview(rows: Section[], points: number[]) {
  const [, project, tools, motivation] = rows;
  const task = project.body;
  const outcome = task.split(/(?<=[.!?])\s+/).find((s) => /\d/.test(s));
  const strength = outcome
    ? points[1] === 40
      ? '직접 구현한 기능의 효과를 전후 수치로 보여줬어요. '
      : '직접 구현한 기능을 실제로 어느 규모까지 운영했는지 드러나요. '
    : points[1] >= 18
      ? '직접 맡은 기능이 구체적이에요. '
      : '프로젝트에서 맡은 역할은 아직 분명하지 않아요. ';
  const goal =
    points[3] === 15
      ? motivation.body
          .trim()
          .split(/(?<=[.!?])\s+/)
          .at(-1)
      : undefined;
  const claim =
    strength +
    (outcome || task) +
    (goal ? ' 입사 후 목표도 구체적이에요. “' + goal + '”' : '');
  const question =
    goal && /모니터링/.test(goal)
      ? '누락을 감지하려면 어떤 원본과 집계값을 비교하고, 늦게 도착한 기록과 실제 누락을 어떻게 구분하겠어요?'
      : /배치|집계/.test(task)
        ? '마감 후 들어온 반품을 반영해 배치를 다시 돌릴 때, 매출이나 반품이 중복되지 않았는지 어떻게 검증했나요?'
        : /쿠폰/.test(task)
          ? '마지막 쿠폰에 두 요청이 동시에 들어오면 한 장만 발급되는지 어떻게 검증했나요?'
          : /결제|주문/.test(task)
            ? '결제는 됐지만 응답이 끊긴 상황에서 중복 주문을 어떻게 막고 검증했나요?'
            : /검색/.test(task)
              ? '이전 검색 응답이 나중에 도착하는 상황을 어떻게 재현하고 검증했나요?'
              : /목록|저장/.test(task)
                ? '목록을 바꾼 직후 앱이나 화면을 닫아도 변경 내용이 유지되는지 어떻게 확인했나요?'
                : '이 프로젝트에서 직접 결정한 부분은 무엇이고, 구현 결과를 어떻게 확인했나요?';
  const gap =
    points[1] < 18
      ? '팀에서 본인이 맡은 기능과 그 결과를 먼저 확인하는 게 좋아요.'
      : points[2] <= 10 && tools.label
        ? tools.label +
          ' 경험을 적었지만, 어떤 부분을 직접 설계하고 검증했는지는 더 확인해야 해요.'
        : points[3] < 15
          ? motivation.reason
          : '다음에는 구현 과정에서 검토한 대안과 결과를 검증한 방법을 확인해 보세요.';
  return claim + '\n\n' + gap + '\n\n“' + question + '”';
}

const sectionKeys = {
  technology: /기술|도구|스택|언어/,
  experience: /경력|경험|인턴|업무/,
  project: /프로젝트|포트폴리오|기여|성과/,
  motivation: /지원동기|포부|지원한이유/,
};
type SectionKey = keyof typeof sectionKeys;
export type Focus = {
  brief?: boolean;
  decisionReview?: boolean;
  sections: SectionKey[];
  assessment?: 'prompt' | 'decision' | 'proof' | 'limit' | 'report';
  interview: number;
};

// 지목한 사람에 관한 질문은 지원서 또는 채점표의 해당 항목을 읽는다.
export function profileFocus(question: string): Focus | undefined {
  const q = question.replace(/\s/g, '');
  if (
    /메일|초안|이동|발송|배정|초대|옮겨|옮기|합격처리|시켜|csv|내려받|선택해|메모/i.test(
      q,
    )
  )
    return;
  const sections = Object.keys(sectionKeys)
    .filter((key): key is SectionKey => key in sectionKeys)
    .filter((key) => sectionKeys[key].test(q));
  const wantsInterview =
    /면접(?:에서|때|용)?(?:무엇|뭘|뭐|질문|물어)|꼬리질문|물어볼|질문(?:을|좀)?(?:하나|한개|두개|만들|뽑|정해|준비)/.test(
      q,
    );
  const howMany =
    q.match(/([1-5]|한|두|세|네|다섯)(?:개|문항|가지|문제)/)?.[1] ?? '1';
  const interview = wantsInterview
    ? Number(howMany) || ['', '한', '두', '세', '네', '다섯'].indexOf(howMany)
    : 0;
  const ai =
    /AI(?:활용|역량)?(?:평가|한테|에게|시험|답변|테스트|결과|리포트|대화)|채점|프롬프트|검증기록|실제답변|평가결과/i.test(
      q,
    );
  const assessment = ai
    ? /프롬프트|지시|뭐라고|물어봤|물었|어떻게요청|요청문/.test(q)
      ? 'prompt'
      : /한계|아쉬|놓[친쳤]|빠[진뜨]|누락|못했|부족|약점|감점|미흡/.test(q)
        ? 'limit'
        : /설계|선택|결정|채택|접근/.test(q)
          ? 'decision'
          : /검증|확인|테스트|근거|증거/.test(q)
            ? 'proof'
            : 'report'
    : undefined;
  return sections.length || assessment || interview
    ? { sections, assessment, interview }
    : undefined;
}

function questions(focus: Focus, claim: string): string[] {
  if (!claim) return [];
  const metric = claim.match(
    /\d[\d,.]*\s*(?:시간|분|초|건|곳|명|%|회|ms)(?:에서\s*\d[\d,.]*\s*(?:시간|분|초|건|곳|명|%|회|ms))?/i,
  )?.[0];
  const first = focus.assessment
    ? focus.assessment === 'prompt'
      ? '이렇게 질문한 이유가 무엇이었고, 답변에서 직접 확인한 부분은 무엇이었나요?'
      : focus.assessment === 'decision'
        ? '이 방식을 택할 때 함께 검토한 대안과 최종 선택 기준은 무엇이었나요?'
        : focus.assessment === 'proof'
          ? '여기서 확인한 결과를 다른 조건에서도 재현하려면 어떤 입력을 추가하시겠어요?'
          : '당시 확인하지 못한 부분을 지금 다시 검증한다면 어떤 입력을 만들고 무엇을 비교하시겠어요?'
    : metric
      ? '‘' +
        metric +
        '’이라는 수치를 어떻게 측정했고, 본인의 변경이 결과에 미친 영향을 어떻게 확인하셨나요?'
      : '이 작업에서 직접 내린 결정 하나와 다른 방법을 택하지 않은 이유를 설명해 주시겠어요?';
  return [
    '“' + claim.slice(0, 260) + '”',
    ...[
      first,
      '가장 먼저 실패했던 조건을 어떻게 재현하셨나요?',
      '다른 팀원이 같은 결과를 얻으려면 어떤 자료와 절차가 필요한가요?',
      '다시 진행한다면 어느 시점에 어떤 검증을 추가하시겠어요?',
      '배포 후 이상 징후를 어떻게 감지하고 어떤 기준에서 변경을 되돌리시겠어요?',
    ].slice(0, focus.interview),
  ];
}
// 원문은 상세 카드에 두고, 서술형 채점 기록의 종결 어미만 대화체로 바꾼다.
function spoken(line: string) {
  return line
    .trim()
    .replace(/([했됐봤줬썼갔왔졌뒀냈었았였])다(?=\.|$)/g, '$1어요')
    .replace(/없다(?=\.|$)/g, '없어요')
    .replace(/있다(?=\.|$)/g, '있어요');
}

function assessmentReview(report: HiringReport, brief: boolean) {
  const { tests, proof, limit } = report.evidence;
  const passed = tests.filter(Boolean).length;
  const dimensions = report.skills
    .map((name, i) => ({ name, score: report.scores[i] }))
    .filter((item, i) => report.weights[i] > 0 && Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score);
  const best = dimensions[0],
    low = dimensions.at(-1);
  const verified =
    tests.length > 0 &&
    passed === tests.length &&
    dimensions.some((d) => d.name === '검증' && d.score === 100);
  const verdict = verified
    ? '구현과 검증이 모두 강점이에요.'
    : best && low && best.score > low.score
      ? `가장 높은 점수를 받은 항목은 ${best.name}(${best.score}점)이에요.`
      : '';
  const testResult = !tests.length
    ? ''
    : passed === tests.length
      ? `테스트 ${tests.length}개를 모두 통과했어요.`
      : `테스트 ${tests.length}개 중 ${passed}개를 통과했어요.`;
  const lead = [
    verdict,
    tests.length
      ? `AI 평가에서 ${report.total}점을 받았고, ${testResult}`
      : `AI 평가에서 ${report.total}점을 받았어요.`,
  ]
    .filter(Boolean)
    .join(' ');
  const gap = spoken(limit);
  const question = report.question.trim();
  const next =
    question.endsWith('?') && !/^(?:https?:|<)/.test(question)
      ? `면접에서는 “${question}”라고 물어보면 좋겠어요.`
      : '';
  if (brief)
    return [
      [verdict, `AI 평가 점수는 ${report.total}점이에요.`, testResult]
        .filter(Boolean)
        .join(' '),
      gap && '다만 ' + gap,
    ].filter(Boolean);
  return [
    lead,
    spoken(proof),
    [gap && '다만 ' + gap, next].filter(Boolean).join(' '),
  ].filter(Boolean);
}

function assessmentLines(focus: Focus, report?: HiringReport): string[] {
  if (!report)
    return ['아직 채점 결과가 없어서 이번 풀이를 평가하기 어려워요.'];
  if (focus.assessment === 'report' && !focus.interview)
    return assessmentReview(report, !!focus.brief);
  const { decision, proof, limit } = report.evidence;
  const lines =
    focus.assessment === 'report'
      ? [decision, proof, limit]
      : focus.assessment
        ? [report.evidence[focus.assessment]]
        : [];
  const present = lines.filter((t) => !!t.trim());
  if (!present.length) return ['해당 항목에 남은 기록이 없습니다.'];
  if (!focus.interview) return present;
  return questions(focus, present.at(-1) ?? '');
}
function focusSections(focus: Focus, rows: Section[]): string[] {
  const keys: SectionKey[] = focus.sections.length
    ? focus.sections
    : ['project'];
  const lines = keys.flatMap((key) => {
    const row = rows.find((r) =>
      sectionKeys[key].test(r.title.replace(/\s/g, '')),
    );
    return row ? [[row.label, row.body].filter(Boolean).join(' · ')] : [];
  });
  if (!lines.length) return ['지원서에서 요청한 항목을 확인할 수 없어요.'];
  return focus.interview ? questions(focus, lines.join(' ')) : lines;
}

function decisionReview(
  person: Context['people'][number],
  ctx: Context,
  lines: string[],
) {
  const entry = ctx.entries.get(person.id);
  const report = entry?.state === '채점 완료' ? entry.report : undefined;
  const score =
    person.screeningScore == null ? '' : '서류 ' + person.screeningScore + '점';
  const state =
    entry?.state ?? (person.inviteId ? ctx.state(person) : undefined);
  const status = [
    score,
    report
      ? 'AI 평가 ' + report.total + '점'
      : state
        ? 'AI 평가 ' + state
        : person.stage === 'AI 평가'
          ? 'AI 평가 배정 전'
          : '',
  ]
    .filter(Boolean)
    .join(', ');
  const lead =
    person.name +
    ' 님은 ' +
    (status ? status + '입니다.' : person.stage + ' 단계에 있어요.');
  const evidence = lines.filter(Boolean).join(' ');
  const project =
    evidence && !/^(지원서 내용을 불러오지|지원서에서 요청한)/.test(evidence)
      ? '지원서에는 “' + evidence.slice(0, 320) + '”라고 적었어요.'
      : evidence;
  if (report) {
    const { proof, limit, tests } = report.evidence;
    const advice =
      person.stage === 'AI 평가' &&
      tests.length &&
      tests.every(Boolean) &&
      proof.trim()
        ? '과제 테스트를 모두 통과해 면접에서 풀이 과정을 더 확인해 볼 만해요.'
        : '합불을 정하기 전에 평가에서 확인된 결과와 남은 쟁점을 함께 검토하는 걸 권해요.';
    return [
      lead,
      advice,
      spoken(proof),
      limit && '다만 ' + spoken(limit),
      project,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  const advice =
    person.stage === 'AI 평가'
      ? state === '미응시'
        ? '아직 응시하지 않았으니 합불은 평가 결과가 나온 뒤에 판단하는 게 좋아요.'
        : '아직 채점 결과가 없어 합불 판단은 보류하는 걸 권해요.'
      : '현재 기록만으로 합불을 정하기보다 공고의 선발 기준과 대조하는 걸 권해요.';
  const check =
    project &&
    /디자인|디자이너/.test(person.position ?? '') &&
    !/^(지원서 내용을 불러오지|지원서에서 요청한)/.test(project)
      ? '화면을 바꾼 뒤 사용자가 겪던 문제가 실제로 줄었는지, 어떻게 확인했는지 물어보면 좋겠어요.'
      : '';
  return [lead, advice, project, check].filter(Boolean).join('\n\n');
}

// 상세 원문은 기존의 권한 검사가 있는 경로에서 표시할 사람만 조회하고, 모델에는 전송하지 않는다.
export async function addEvidence(
  result: Finding,
  ctx: Context,
  url: string,
  signal: AbortSignal,
  review: boolean,
  individual = false,
  question = '',
  focus?: Focus,
): Promise<void> {
  const records = result.step.records;
  const visible = result.details.slice(0, 5);
  const evidence = await Promise.all(
    visible.map(async (row) => {
      const person = ctx.people.find((p) => p.id === row.id);
      if (focus?.assessment) {
        const entry = ctx.entries.get(row.id);
        return assessmentLines(
          focus,
          entry?.state === '채점 완료'
            ? (entry.report ?? undefined)
            : undefined,
        );
      }
      if (person && records && records.source !== '서류')
        return matchedExcerpts(records, localSections(records, ctx, person));
      if (
        !person ||
        (!records && person.hasProfile === undefined && !person.email)
      )
        return [];
      try {
        const res = await (ctx.read ?? fetch)(url + '/' + row.id, {
          signal,
          cache: 'no-store',
        });
        if (!res.ok) throw Error('application');
        const data: unknown = await res.json();
        if (records) {
          const { profile, applicationText } = plainApplication.parse(data);
          return matchedExcerpts(
            records,
            applicationSections(profile, applicationText),
          );
        }
        const parsed = application.safeParse(data);
        if (!parsed.success) {
          const raw = plainApplication.parse(data).applicationText;
          if (!raw) return [];
          const lines = plainEvidence(raw, question, review);
          return focus?.interview ? questions(focus, lines.join(' ')) : lines;
        }
        const rows = parsed.data.profile.rows;
        if (focus) return focusSections(focus, rows);
        if (
          individual &&
          'previewRubric' in person &&
          person.previewRubric &&
          rows.length === 4 &&
          rows.every((r, i) => r.title === rubric[i].title)
        ) {
          const levels = rows.map((r) =>
            [10, 14, 18, 23, 25].indexOf(r.points),
          );
          if (levels.every((n) => n >= 0)) {
            const result = grade(levels, rows[1].body);
            if (result.total === person.screeningScore) {
              return [applicationReview(rows, result.points)];
            }
          }
        }
        return excerpts(rows, review);
      } catch {
        return review || records
          ? ['지원서 내용을 불러오지 못했어요. 다시 확인해 주세요.']
          : [];
      }
    }),
  );
  signal.throwIfAborted();
  const shown = new Set<string>();
  for (const [i, row] of visible.entries()) {
    const items = evidence[i];
    if (focus?.decisionReview) {
      const person = ctx.people.find((p) => p.id === row.id);
      if (person) row.evidence = decisionReview(person, ctx, items);
      continue;
    }
    if (records || focus) {
      row.evidence =
        items.join(focus?.assessment === 'report' ? '\n\n' : '\n') ||
        '확인할 수 있는 지원서 항목이 없어요.';
      continue;
    }
    const entry = ctx.entries.get(row.id);
    const report = individual && entry?.state === '채점 완료' && entry.report;
    if (report) items.unshift(assessmentReview(report, false).join('\n\n'));
    if (review) {
      row.evidence = items.join('\n') || '확인할 수 있는 지원서 항목이 없어요.';
    } else {
      const line = items.find((s) => !shown.has(s)) ?? items[0];
      if (!line) continue;
      shown.add(line);
      row.evidence = line;
    }
  }
}
