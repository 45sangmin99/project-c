import { splitSchema, planScreeningSplit } from './hiring-split';
import { rankWindow } from './hiring-window';
import { planBatch } from '../../app/(company)/company/hiring/agent-batch';
import { verifiedFilter } from './hiring-filters';
import { unsafeAction } from './hiring-guard';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { jobStep } from '../hiring-plan';
import {
  runQuery,
  type Finding,
} from '../../app/(company)/company/hiring/agent-tools';
import {
  mailDraft,
  mailRecipients,
} from '../../app/(company)/company/hiring/agent-mail';
import { reviewEvidence } from '../../app/(company)/company/hiring/agent-screening';
import {
  anonymizeResults,
  requestsPrivacy,
} from '../../app/(company)/company/hiring/agent-privacy';
import type { HiringBoard } from './hiring-board';
import { chooseHiringTool } from './hiring-tool-call';

const ids = z.array(z.uuid()).max(5000);
const question = z.string().trim().min(1).max(2000);
export const hiringRequest = z.strictObject({
  org: z.uuid(),
  jobId: z.uuid(),
  question,
  history: z.array(question).max(4),
  selected: ids,
  previous: ids,
  excluded: ids,
  anonymous: z.boolean(),
});
type Input = z.infer<typeof hiringRequest>;
const source = z
  .enum(['all', 'named', 'selected', 'previous', 'remaining'])
  .describe(
    'all 현재 공고, named 질문에 명시한 이름, selected 보드 체크, previous 직전 명단, remaining 이동 대상 외 남은 서류',
  );
const amount = z.int().min(1).max(5000);
const score = z.number().min(0).max(100);
const filters = {
  source,
  stage: z
    .string()
    .min(1)
    .max(32)
    .optional()
    .describe('현재 전형만. 이동 목적지 제외'),
  position: z.string().min(1).max(120).optional(),
  bottom: amount
    .optional()
    .describe('서류 점수 하위 인원. 낮은 순 N명. top과 함께 사용하지 않는다'),
  top: amount
    .optional()
    .describe('지정한 점수 기준 상위 인원. 500등까지는 500'),
  metric: z.enum(['AI', '서류']).optional(),
  state: z.string().max(32).optional(),
  minScore: score.optional(),
  maxScore: score.optional(),
};
const memo = z.string().trim().min(1).max(1000);
const boardActions = {
  preview_note: 'note',
  preview_invite: 'invite',
  preview_interview: 'interview',
  preview_accept: 'accept',
  preview_reject: 'reject',
  preview_return: 'move',
  export_csv: 'csv',
} as const;
const tools = {
  clear_selection: ['현재 보드 체크 전체 해제', z.strictObject({})],
  preview_note: [
    '전형은 그대로 두고 메모만 남기기',
    z.strictObject({ ...filters, memo }),
  ],
  preview_invite: [
    '이미 AI 평가 단계인 지원자 시험 초대 또는 배정',
    z.strictObject(filters),
  ],
  preview_interview: [
    '서류 또는 채점 완료된 AI 평가에서 면접으로 이동',
    z.strictObject({ ...filters, thenMail: z.boolean().optional() }),
  ],
  preview_accept: ['한 지원자의 최종 합격 확정 준비', z.strictObject(filters)],
  preview_reject: ['불합격 처리 준비. 메일과 별도', z.strictObject(filters)],
  preview_return: [
    '선택한 지원자를 직전 전형으로 되돌리기',
    z.strictObject(filters),
  ],
  export_csv: ['지원자 명단 CSV 다운로드 준비', z.strictObject(filters)],
  preview_screening_split: [
    '서류 순위 구간별로 면접 직행과 AI 평가를 동시에 배정하고 나머지에서 재검토 대상과 탈락 메일 대상을 분리한다. 전체 작업을 한 번에 확인한다.',
    splitSchema,
  ],
  search_applicants: [
    '읽기 전용. 지원자 명단이나 인원수만 질문할 때 사용. 보드 체크 요청은 select_applicants를 사용한다.',
    z.strictObject({ ...filters, countOnly: z.boolean().optional() }),
  ],
  select_applicants: [
    '조건에 맞는 명단을 보드에서 선택 또는 체크한다. 비율과 순위나 직무도 가능하다. 이동은 preview_move 사용',
    z.strictObject(filters),
  ],
  open_application: [
    '지원자 한 명의 이력서 또는 지원서 원문 열기',
    z.strictObject({
      source,
      position: filters.position,
      ordinal: amount.optional().describe('명단에서 몇 번째인지 명시한 경우만'),
    }),
  ],
  preview_move: [
    '서류에서 AI 평가로 이동할 명단과 선택적 메모를 한 번에 준비. 확정은 사용자가 한다.',
    z.strictObject({
      ...filters,
      memo: memo.optional(),
      memoTop: amount
        .optional()
        .describe('이동할 사람 중 메모를 남길 상위 인원'),
      remainingMemo: memo.optional(),
      remainingCount: amount
        .optional()
        .describe('요청에 명시한 잔여 인원수만 지정. 추정이나 계산 금지'),
      thenMail: z.boolean().optional(),
      rejectionDraft: z.boolean().optional(),
    }),
  ],
  review_applications: [
    '지원서 원문 근거로 다시 볼 사람을 추천한다. 남은 사람은 remaining',
    z.strictObject({
      source,
      position: filters.position,
      count: z.int().min(1).max(5).optional(),
    }),
  ],
  draft_mail: [
    '수신자 확인과 메일 초안 작성. 발송하지 않는다.',
    z.strictObject({
      ...filters,
      purpose: z
        .enum(['면접', 'AI평가', '서류접수안내', '서류탈락', '전형결과안내'])
        .optional(),
    }),
  ],
  other_request: [
    '위 도구가 지원하지 않는 상담, 통계 분석, 개별 평가, 과제, 복합 작업은 기존 담당 기능으로 전달',
    z.strictObject({}),
  ],
} as const;
type Name = keyof typeof tools;
type Args = z.infer<(typeof tools)[Name][1]>;
type Output =
  | { result: Finding; revisions?: number[]; remainingRevisions?: number[] }
  | { delegate: true };
function message(summary: string): Output {
  return {
    result: {
      step: jobStep.parse({ show: 'text' }),
      summary,
      text: summary,
      ids: [],
      details: [],
    },
  };
}

export async function hiringMcp(
  input: Input,
  board: HiringBoard,
  key: string,
  signal: AbortSignal,
  choose = chooseHiringTool,
): Promise<Output> {
  const { job, manage, read } = board;
  if (job.id !== input.jobId) throw Error('job');
  const ctx = {
    ...board.ctx,
    read,
    people: board.ctx.people.filter((p) => p.jobId === job.id),
  };
  const byId = new Map(ctx.people.map((p) => [p.id, p]));
  for (const list of [input.selected, input.previous, input.excluded]) {
    if (new Set(list).size !== list.length || list.some((id) => !byId.has(id)))
      return message('지원자 명단이 변경됐어요. 다시 조회해 주세요.');
  }
  ctx.selected = new Set(input.selected);
  const excluded = new Set(input.excluded);
  const remaining = ctx.people.filter(
    (p) => p.stage === '서류' && !excluded.has(p.id),
  );
  const names = [
    ...new Set(ctx.people.map((p) => p.name).filter(Boolean)),
  ].sort((a, b) => b.length - a.length);
  const aliases = new Map<string, string>();
  function mask(raw: string) {
    let value = raw
      .replace(/[\w.+-]+@[\w.-]+/g, '[이메일]')
      .replace(/(?:01|\+82[-. ]?1)\d[-. ]?\d{3,4}[-. ]?\d{4}/g, '[전화번호]');
    for (const name of names)
      if (value.includes(name)) {
        if (!aliases.has(name))
          aliases.set(name, '[후보' + (aliases.size + 1) + ']');
        value = value.replaceAll(name, aliases.get(name)!);
      }
    return value;
  }
  const prompt = mask(input.question);
  const compact = prompt.toLowerCase().replace(/\s/g, '');
  const ranks = Array.from(
    compact.replaceAll(',', '').matchAll(/(\d+)(?:명|등|위)/g),
    (m) => Number(m[1]),
  );
  const splitScope =
    compact.includes('면접') && compact.includes('ai평가') && ranks.length >= 2;
  const named = ctx.people.filter((p) => aliases.has(p.name));
  const anonymous = input.anonymous || requestsPrivacy(input.question);
  const modelInput = {
    question: prompt,
    history: input.history.map(mask),

    positions: [
      ...new Set(
        ctx.people
          .map((p) => p.position)
          .filter(
            (v) =>
              v && prompt.replaceAll(' ', '').includes(v.replaceAll(' ', '')),
          ),
      ),
    ].slice(0, 40),
  };
  const url =
    '/api/company/recruiting/' + input.org + '/jobs/' + job.id + '/applicants';

  async function execute(name: Name, args: Args): Promise<Output> {
    signal.throwIfAborted();
    if (name === 'other_request') return { delegate: true };
    if (name === 'review_applications' && named.length === 1)
      return { delegate: true };
    const change =
      name in boardActions ||
      name === 'preview_screening_split' ||
      name === 'preview_move' ||
      name === 'select_applicants' ||
      name === 'clear_selection' ||
      name === 'draft_mail';
    if (change && unsafeAction(input.question, name))
      return message(
        '변경하지 않았어요. 실행할 작업과 대상을 다시 확인해 주세요.',
      );
    if (change && (!manage || job.closed || anonymous))
      return message('현재 권한이나 조회 조건에서는 요청을 처리할 수 없어요.');
    if (name === 'clear_selection')
      return {
        result: {
          step: jobStep.parse({ action: 'select' }),
          summary: '선택을 해제했어요.',
          boardSelection: true,
          ids: [],
          details: [],
        },
      };
    if (name === 'preview_screening_split') {
      if (
        !manage ||
        anonymous ||
        job.closed ||
        named.length ||
        modelInput.positions.length
      )
        return message(
          '현재 권한이나 범위로는 공고 전체의 서류 전형을 나눌 수 없어요.',
        );
      const splitArgs = splitSchema.parse(args);
      if (
        !ranks.includes(splitArgs.interviewThrough) ||
        !ranks.includes(splitArgs.assessmentThrough) ||
        (splitArgs.rejectionMail && !/탈락|불합격/.test(prompt)) ||
        (!splitArgs.rejectionMail &&
          /(?:탈락|불합격)(?:안내)?메일/.test(compact)) ||
        (splitArgs.reviewCount === 0 && /눈에띄|추천|추가검토/.test(compact)) ||
        ((splitArgs.rejectionMail || splitArgs.interviewMail) &&
          !/메일|email|전자우편/i.test(prompt))
      )
        return message(
          '순위와 메일 요청을 확인해 주세요. 변경된 내용은 없어요.',
        );
      const plan = await planScreeningSplit(splitArgs, ctx, job, url, signal);
      if (typeof plan === 'string') return message(plan);
      const { split } = plan;
      return {
        result: plan,
        revisions: plan.ids.map((id) => byId.get(id)!.revision),
        remainingRevisions: [...split.reviewIds, ...split.rejectionIds].map(
          (id) => byId.get(id)!.revision,
        ),
      };
    }
    if (!('source' in args)) throw Error('missing scope');
    const resolve = (list: string[]) => list.map((id) => byId.get(id)!);
    const people =
      args.source === 'remaining'
        ? remaining
        : args.source === 'previous'
          ? resolve(input.previous)
          : args.source === 'selected'
            ? resolve(input.selected)
            : args.source === 'named'
              ? named
              : ctx.people;
    if (!people.length) return message('이 범위에서 지원자를 찾지 못했어요.');
    if (
      named.length &&
      args.source !== 'named' &&
      (change || name === 'open_application')
    )
      return message('지정한 지원자와 요청 대상이 일치하지 않아요.');
    if (name === 'select_applicants' || name === 'search_applicants') {
      const window = rankWindow(
        prompt,
        { ...ctx, people },
        name === 'select_applicants',
      );
      if (window) return window;
    }
    let pool = args.position
      ? people.filter((p) => p.position === args.position)
      : people;
    if (!pool.length) return message('해당 직무에 일치하는 지원자가 없어요.');
    if (
      args.source === 'named' &&
      change &&
      new Set(pool.map((p) => p.name)).size !== pool.length
    )
      return message('동명이인이 있어요. 보드에서 대상을 선택해 주세요.');
    if (name === 'open_application') {
      if (args.source === 'all' || args.source === 'remaining')
        return message('열어 볼 지원자 이름이나 명단을 알려 주세요.');
      if (args.source !== 'named' && 'ordinal' in args && args.ordinal)
        pool = pool.slice(args.ordinal - 1, args.ordinal);
      if (!pool.length) return message('해당 순서에 지원자가 없어요.');
      const result: Finding = {
        step: jobStep.parse({ show: 'list' }),
        openApplication: true,
        ids: pool.map((p) => p.id),
        summary: pool.length === 1 ? '' : '지원자를 한 명 선택해 주세요.',
        details: pool.map((p) => ({
          id: p.id,
          label: [p.position, p.stage, '#' + p.id.slice(0, 8)].join(' · '),
        })),
      };
      return { result };
    }
    if (name === 'review_applications') {
      const result = await reviewEvidence(
        ctx,
        url,
        signal,
        pool,
        args.source === 'remaining' ? '남은 서류 지원자' : '지원자',
        args.position,
        '검토할 지원자가 없어요.',
        true,
        ('count' in args && args.count) || 3,
      );
      return { result };
    }
    const filter = z.object(filters).parse(args);
    if (name === 'preview_interview' && filter.stage === '면접')
      filter.stage = undefined;
    if (filter.stage && !job.stages.includes(filter.stage)) {
      const canonical = (stage: string) =>
        stage
          .toLowerCase()
          .replace(/\s/g, '')
          .replace(/(?:단계|전형|스테이지)$/, '');
      const key = canonical(filter.stage);
      const matches = job.stages.filter((stage) => canonical(stage) === key);
      if (matches.length === 1) filter.stage = matches[0];
    }
    if (name === 'preview_move' && filter.stage === 'AI 평가')
      filter.stage = '서류';
    if (
      name === 'draft_mail' &&
      filter.stage &&
      !input.question.includes(filter.stage + ' 전형') &&
      ['selected', 'previous', 'named'].includes(args.source)
    )
      filter.stage = undefined;

    let limit = filter.bottom ?? filter.top;

    if (name === 'draft_mail' && input.question.startsWith('서류 전형'))
      filter.stage = '서류';
    if (filter.stage && !job.stages.includes(filter.stage))
      return message('공고에 없는 전형입니다.');
    if (name === 'preview_move') {
      if (
        job.stages[0] !== '서류' ||
        job.stages[1] !== 'AI 평가' ||
        (filter.stage && filter.stage !== '서류')
      )
        return message('서류에서 AI 평가로 이동할 수 없는 전형입니다.');
      if (
        args.source === 'all' &&
        !filter.stage &&
        !limit &&
        filter.minScore == null &&
        filter.maxScore == null &&
        !filter.position
      )
        return message('이동할 지원자 범위를 알려 주세요.');
      if (
        ['named', 'previous', 'selected'].includes(args.source) &&
        pool.some((p) => p.stage !== '서류')
      )
        return message('이미 다른 전형에 있는 지원자가 포함돼 있어요.');
      filter.stage = '서류';
    }
    const proposal = jobStep.parse({
      action:
        name === 'preview_move'
          ? 'move'
          : name === 'select_applicants'
            ? 'select'
            : 'none',
      state: filter.state,
      stage: filter.stage,
      metric: filter.metric ?? '서류',
      take: limit,
      order: filter.bottom ? 'low' : filter.top ? 'high' : 'none',
      min: filter.minScore,
      max: filter.maxScore,
      show: 'countOnly' in args && args.countOnly ? 'summary' : 'list',
    });
    const verified = verifiedFilter(
      input.question,
      { ...ctx, people: pool },
      proposal,
    );
    if (typeof verified === 'string') return message(verified);
    if (
      (verified.min ?? 0) > (verified.max ?? 100) ||
      (filter.top && filter.bottom && !verified.take)
    )
      return message('점수와 순위 범위를 확인해 주세요.');
    if (
      name === 'draft_mail' &&
      verified.take &&
      compact.startsWith('ai평가') &&
      verified.metric === 'AI'
    )
      verified.stage = 'AI 평가';
    if (
      name === 'preview_move' ||
      (name === 'preview_interview' &&
        compact.startsWith('서류') &&
        !compact.includes('ai평가'))
    ) {
      verified.stage = '서류';
      verified.metric = '서류';
    }
    if (
      verified.take &&
      !verified.stage &&
      args.source === 'all' &&
      verified.metric === '서류' &&
      !verified.conditions.length
    )
      verified.stage = '서류';
    if (
      limit &&
      !verified.take &&
      verified.min == null &&
      verified.max == null &&
      !verified.conditions.length
    )
      return message('인원을 확인하지 못해 명단을 변경하지 않았어요.');
    limit = verified.take;
    const result = runQuery(
      verified,
      { ...ctx, people: pool },
      undefined,
      undefined,
      new Map(),
    );
    const { ids } = result;
    if (name === 'search_applicants') return { result };
    if (!ids.length || ids.length > 5000 || (limit && limit > ids.length))
      return message(
        '조건에 맞는 지원자는 ' +
          ids.length +
          '명이에요. 대상 범위를 확인해 주세요.',
      );
    const targets = resolve(ids);
    const revisions = targets.map((p) => p.revision);
    result.details = [];
    result.reply = undefined;
    if (name in boardActions) {
      const action = boardActions[name as keyof typeof boardActions];
      if (
        args.source === 'all' &&
        !limit &&
        !verified.stage &&
        !verified.role &&
        !verified.roles?.length &&
        verified.min == null &&
        verified.max == null &&
        action !== 'csv'
      )
        return message('처리할 대상이나 전형을 지정해 주세요.');
      if (
        action === 'invite' &&
        targets.some(
          (p) => p.stage !== 'AI 평가' || p.inviteId || ctx.entries.has(p.id),
        )
      )
        return message('AI 평가 단계의 초대 전 지원자를 확인해 주세요.');
      if (action === 'interview') {
        const direct =
          compact.includes('서류') &&
          targets.every(
            (p) =>
              p.stage === '서류' &&
              !p.inviteId &&
              !ctx.entries.has(p.id) &&
              p.screeningScore != null,
          );
        const assessed = targets.every(
          (p) =>
            p.stage === 'AI 평가' &&
            ctx.entries.get(p.id)?.state === '채점 완료',
        );
        if ((!direct && !assessed) || !job.stages.includes('면접'))
          return message(
            '평가 배정 전 서류 지원자 또는 AI 평가 채점이 끝난 지원자를 같은 전형에서 선택해 주세요.',
          );
        result.destination = '면접';
      }
      if (action === 'accept' && ids.length !== 1)
        return message('최종 합격은 지원자 한 명씩 확인해 주세요.');
      if (action === 'note') {
        if (
          !('memo' in args) ||
          !args.memo ||
          !input.question.includes(args.memo)
        )
          return message('남길 메모 문구를 확인해 주세요.');
        result.text = args.memo;
      }
      if (action === 'move') {
        const stage = targets[0].stage,
          index = job.stages.indexOf(stage);
        if (index < 1 || !targets.every((p) => p.stage === stage))
          return message('같은 전형에서 되돌릴 지원자를 선택해 주세요.');
        result.destination = job.stages[index - 1];
      }
      result.step.action = action;
      result.previewAction = action !== 'csv';
      result.summary = ids.length + '명의 대상자를 확인해 주세요.';
    } else if (name === 'select_applicants') {
      result.boardSelection = true;
      result.step.action = 'select';
      result.summary =
        limit && verified.metric === '서류'
          ? `서류 점수 ${verified.order === 'low' ? '하위' : '상위'} ${ids.length}명을 선택했어요. ${verified.order === 'low' ? '최고점' : '최저점'}은 ${targets.at(-1)?.screeningScore}점이에요.`
          : ids.length + '명을 선택했어요.';
    } else if (name === 'draft_mail') {
      result.mail = true;
      result.mailDraft = mailDraft(
        job.title,
        targets,
        ctx,
        ('purpose' in args ? args.purpose : undefined) ??
          (limit ? '일반' : undefined),
      );
      result.summary =
        (limit && verified.stage === 'AI 평가' && verified.metric === 'AI'
          ? 'AI 평가 ' + (verified.order === 'low' ? '하위 ' : '상위 ')
          : '대상 ') +
        ids.length +
        '명 · 수신 주소 ' +
        mailRecipients(targets).addresses.length +
        '개';
    } else {
      const move = tools.preview_move[1].parse(args);
      // Preserve the exact literal memo when the independently resolved IDs agree.
      // Failure to recognize a phrase here never discards a valid model plan.
      const literal = planBatch(input.question, ctx);
      if (
        literal &&
        typeof literal !== 'string' &&
        literal.batchMemo &&
        literal.ids.length === ids.length &&
        literal.ids.every((id, i) => ids[i] === id)
      ) {
        move.memo = literal.batchMemo.text;
        move.memoTop = literal.batchMemo.personIds.length;
        move.remainingMemo = literal.remainingMemo?.text;
        move.rejectionDraft = !!literal.rejectionIds;
        move.remainingCount =
          literal.remainingMemo?.personIds.length ??
          literal.rejectionIds?.length;
      }
      if (
        move.memoTop &&
        move.remainingMemo &&
        !move.memo &&
        !move.rejectionDraft &&
        !move.remainingCount &&
        !input.question.includes('나머지') &&
        !input.question.includes('남은')
      ) {
        move.memo = move.remainingMemo;
        move.remainingMemo = undefined;
      }
      if (
        (input.question.includes('메모') &&
          !move.memo &&
          !move.remainingMemo) ||
        (input.question.includes('메일') && !move.rejectionDraft)
      )
        return message(
          '요청한 부가 작업의 대상을 확인하지 못했어요. 이동도 적용하지 않았어요.',
        );
      if (
        (move.memoTop && (!move.memo || move.memoTop > ids.length)) ||
        (move.remainingMemo && move.rejectionDraft) ||
        (move.remainingCount != null &&
          !move.remainingMemo &&
          !move.rejectionDraft)
      )
        return message('메모 대상과 문구를 확인해 주세요.');
      if (
        [move.memo, move.remainingMemo].some(
          (t) => t && !input.question.includes(t),
        )
      )
        return message(
          '메모 문구가 요청과 일치하지 않아요. 원문을 확인해 주세요.',
        );
      result.step.action = 'move';
      result.previewAction = true;
      result.summary = '서류 → AI 평가 · ' + ids.length + '명';
      if (move.memo) {
        const ranked = runQuery(
          jobStep.parse({ order: 'high', metric: '서류', take: move.memoTop }),
          { ...ctx, people: targets },
          undefined,
          undefined,
          new Map(),
        );
        const personIds = move.memoTop ? ranked.ids : ids;
        if (move.memoTop && personIds.length !== move.memoTop)
          return message('서류 점수가 있는 메모 대상이 부족해요.');
        result.batchMemo = { personIds, text: move.memo };
        result.summary +=
          ' · ' + personIds.length + '명 메모 “' + move.memo + '”';
      }
      if (move.remainingMemo || move.rejectionDraft) {
        const moved = new Set(ids);
        const rest = pool
          .filter((p) => p.stage === '서류' && !moved.has(p.id))
          .map((p) => p.id);
        if (move.remainingCount != null && move.remainingCount !== rest.length)
          return message(
            '이동 후 남는 서류 지원자는 ' +
              rest.length +
              '명입니다. 요청한 인원과 일치하지 않아요.',
          );
        if (!rest.length || rest.length > 5000)
          return message('남은 서류 명단을 확인해 주세요.');
        if (move.remainingMemo)
          result.remainingMemo = { personIds: rest, text: move.remainingMemo };
        if (move.rejectionDraft) {
          result.rejectionIds = rest;
          result.summary += ' · 나머지 ' + rest.length + '명 탈락 메일 초안';
        }
        if (move.remainingMemo)
          result.summary +=
            ' · 나머지 ' + rest.length + '명 메모 “' + move.remainingMemo + '”';
      }
    }
    if (
      (name === 'preview_interview' || name === 'preview_move') &&
      /메일|email|전자우편/i.test(prompt) &&
      !/탈락|불합격|나머지|남은/.test(prompt) &&
      (('thenMail' in args && args.thenMail) || name === 'preview_interview')
    ) {
      result.afterMoveMail = mailDraft(
        job.title,
        targets,
        ctx,
        name === 'preview_interview' ? '면접' : 'AI평가',
      );
    }
    const restIds = result.remainingMemo?.personIds ?? result.rejectionIds;
    return {
      result,
      revisions,
      remainingRevisions: restIds?.map((id) => byId.get(id)!.revision),
    };
  }

  const server = new McpServer({ name: 'sphinx-hiring', version: '1.0.0' });
  const client = new Client({ name: 'sphinx-raon', version: '1.0.0' });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const available = new Set<string>();
  try {
    for (const name of Object.keys(tools) as Name[]) {
      const [description, schema] = tools[name];
      available.add(name);
      server.registerTool(
        name,
        {
          description,
          inputSchema: schema,
          annotations: { readOnlyHint: true, openWorldHint: false },
        },
        async (data: unknown) => {
          const output = await execute(name, schema.parse(data));
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(output) }],
          };
        },
      );
    }
    await server.connect(remote);
    await client.connect(local);
    const catalog = (await client.listTools()).tools.map(
      ({ name, description, inputSchema }) => ({
        type: 'function',
        function: { name, description, parameters: inputSchema },
      }),
    );
    const offered = catalog
      .filter((t) =>
        splitScope
          ? ['preview_screening_split', 'other_request'].includes(
              t.function.name,
            )
          : t.function.name !== 'preview_screening_split',
      )
      .filter((t) => !unsafeAction(input.question, t.function.name));
    let call = await choose(key, signal, offered, modelInput);
    if (splitScope !== (call.name === 'preview_screening_split'))
      return message(
        '전형별 대상을 모두 확인하지 못했어요. 변경된 내용은 없어요.',
      );
    // A read-only search cannot check rows. Let the model resolve a conflict,
    // with a no-action option and no access to stage changes.
    if (
      call.name === 'search_applicants' &&
      !unsafeAction(input.question, 'select_applicants') &&
      /(?:선택|체크)(?:해|해줘|해주세요|하기|하자)?[.!]*$/.test(prompt.trim())
    ) {
      call = await choose(
        key,
        signal,
        offered.filter((t) =>
          ['select_applicants', 'other_request'].includes(t.function.name),
        ),
        modelInput,
      );
    }
    if (!available.has(call.name)) throw Error('unknown tool');
    const fields = { ...call.arguments };
    if ('position' in fields && !modelInput.positions.length)
      delete fields.position;
    if (
      modelInput.positions.length === 1 &&
      call.name !== 'other_request' &&
      call.name !== 'preview_screening_split' &&
      call.name !== 'clear_selection'
    )
      fields.position = modelInput.positions[0];
    if ('source' in fields) {
      // Explicit board references must never expand to an unrelated group.
      const ref = prompt.replace(/\s/g, '');
      if (named.length) fields.source = 'named';
      else if (ref.startsWith('그중') || ref.startsWith('그중에서'))
        fields.source = 'previous';
      else if (/^(?:지금|현재|내가|방금)?(?:체크|선택)(?:한|된|해둔)/.test(ref))
        fields.source = 'selected';
      else if (
        /^(?:아까나온|직전|방금|이전)(?:의)?(?:명단|목록|결과)/.test(ref)
      )
        fields.source = 'previous';
      else if (
        /^(?:이전이동대상제외하고|이동대상에서빠진|남은|나머지|잔여)/.test(ref)
      )
        fields.source = 'remaining';
      else if (
        (/^(?:자[,，]?)?(?:서류|전체|공고전체|AI평가)/i.test(ref) ||
          modelInput.positions.some(
            (p) => p && ref.startsWith(p.replaceAll(' ', '')),
          )) &&
        !/(?:체크한|선택한|직전명단|이전명단)/.test(ref)
      )
        fields.source = 'all';
    }
    if (
      fields.source === 'named' &&
      !named.length &&
      input.previous.length &&
      call.name === 'open_application'
    )
      fields.source = 'previous';
    for (const k of ['memo', 'remainingMemo', 'stage', 'state', 'position'])
      if (fields[k] === '' || fields[k] === null) delete fields[k];
    if (call.name === 'preview_move') {
      if (
        typeof fields.remainingMemo === 'string' &&
        !prompt.includes(fields.remainingMemo) &&
        !prompt.includes('나머지') &&
        !prompt.includes('남은')
      )
        delete fields.remainingMemo;
      if (
        !prompt.includes('메일') &&
        !prompt.includes('나머지') &&
        !prompt.includes('남은') &&
        fields.memo === fields.remainingMemo
      )
        delete fields.remainingMemo;
      if (fields.memo === prompt) delete fields.memo;
      if (!fields.memo && fields.memoTop) {
        const quoted = prompt.match(/[“‘"']([^”’"']+)[”’"']/);
        if (quoted && !prompt.includes('나머지') && !prompt.includes('남은'))
          fields.memo = quoted[1];
      }
      if (
        fields.rejectionDraft &&
        fields.remainingMemo &&
        !fields.memo &&
        !prompt.includes('메모') &&
        !prompt.includes('기록')
      ) {
        delete fields.remainingMemo;
        delete fields.memoTop;
      }
      if (
        fields.memo === fields.remainingMemo &&
        !prompt.includes('나머지') &&
        !prompt.includes('남은')
      )
        delete fields.remainingMemo;
      if (fields.remainingMemo === prompt) delete fields.remainingMemo;
      if (fields.rejectionDraft && !/메일|email|전자우편/i.test(prompt))
        delete fields.rejectionDraft;
      if (
        fields.remainingCount &&
        !prompt.replace(/,/g, '').includes(String(fields.remainingCount))
      )
        delete fields.remainingCount;
    }

    const parsed = tools[call.name as Name][1].safeParse(fields);
    if (!parsed.success) {
      if (splitScope)
        return message(
          '전형별 순위와 인원을 확인해 주세요. 변경된 내용은 없어요.',
        );
      throw parsed.error;
    }
    const args = parsed.data;
    const response = await client.callTool(
      { name: call.name, arguments: args },
      undefined,
      { signal },
    );
    if (response.isError) throw Error('tool error');
    const content = z
      .tuple([z.object({ type: z.literal('text'), text: z.string() })])
      .parse(response.content);
    const output: Output = JSON.parse(content[0].text);
    if ('result' in output) {
      if (input.excluded.length && output.result.step.action === 'none')
        output.result.remainingExcluded = input.excluded;
      if (anonymous) output.result = anonymizeResults([output.result], ctx)[0];
    }
    return output;
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
}
