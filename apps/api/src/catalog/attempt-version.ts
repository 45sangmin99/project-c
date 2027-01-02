import { documentTopics, selectTopic, type Condition } from './staff-router.js';
import {
  type Database,
  problems as p,
  problemVersions as v,
  problemSecrets as secret,
} from '@project-c/database';
import {
  allowedModelsSchema,
  workspaceDeliverables,
  workspaceSections,
  type WorkspaceStaff,
  workspaceStaffList,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { and, eq } from 'drizzle-orm';
import type { WorkspaceConfig } from '../workspaces/workspace-config.js';
import { fail, status, type Attempt } from '../workspaces/workspace-policy.js';
import type { Transaction } from '../workspaces/workspace-store.js';
import { bundledMaterial } from './practice-materials.js';
import { imageMaterial } from './material-bundle.js';
import { catalogEnabled } from './freeze-problem.js';

// 대기 중에 공개판이 교체되면 새 버전 확인부터 다시 받는다.
// 이미 진행 중인 응시는 이 절차를 거치지 않고 기존 행을 재사용한다.
export async function settingsForAttempt(
  tx: Transaction,
  config: WorkspaceConfig,
  id: string,
  confirmed?: string,
) {
  if (!catalogEnabled()) return config.problem(id);
  const [problem] = await tx
    .select({ listed: p.listed, current: p.currentVersionId })
    .from(p)
    .where(eq(p.id, id))
    .for('share');
  if (!problem) return config.problem(id);
  if (!problem.listed || !problem.current)
    fail('NOT_AVAILABLE', '지금 응시할 수 없는 문제입니다.', 403);
  const [version] = await tx
    .select({
      problemVersionId: v.id,
      durationSeconds: v.durationSeconds,
      submissionLimit: v.submissionLimit,
      materialsKey: v.materialsKey,
      number: v.number,
      details: v.details,
    })
    .from(v)
    .where(
      and(
        eq(v.id, problem.current),
        eq(v.problemId, id),
        eq(v.state, 'PUBLISHED'),
      ),
    );
  const material = version && bundledMaterial({ ...version, problemId: id });
  if (
    !version?.materialsKey ||
    !(material
      ? imageMaterial(material).key === version.materialsKey
      : version.materialsKey.startsWith('practice-materials/' + id + '/'))
  ) {
    fail('NOT_AVAILABLE', '아직 실습 자료가 준비되지 않았습니다.', 403);
  }
  if (confirmed !== version.problemVersionId)
    fail('VERSION_CHANGED', '공개된 문제와 제한 시간을 다시 확인해 주세요.');
  const { problemVersionId, durationSeconds, submissionLimit, materialsKey } =
    version;
  const allowedModels = allowedModelsSchema
    .optional()
    .parse(version.details.allowedModels);
  return {
    problemVersionId,
    durationSeconds,
    submissionLimit,
    materialsKey,
    allowedModels,
  };
}

function pinnedVersion(a: Attempt) {
  return a.problemVersionId
    ? and(
        eq(v.id, a.problemVersionId),
        eq(v.problemId, a.problemId),
        eq(v.state, 'PUBLISHED'),
      )
    : undefined;
}

export async function attemptStatus(
  db: Database,
  a: Attempt,
): Promise<WorkspaceStatus> {
  const where = pinnedVersion(a);
  if (!where || !a.startedAt) return status(a);
  const [pinnedProblem] = await db
    .select({
      title: v.title,
      client: v.client,
      request: v.request,
      number: v.number,
      rights: v.rights,
      details: v.details,
    })
    .from(v)
    .where(where);
  if (!pinnedProblem)
    fail('UNAVAILABLE', '저장된 응시의 문제 버전을 확인할 수 없습니다.', 503);
  const { rights, details, ...brief } = pinnedProblem;
  const material = bundledMaterial({
    problemId: a.problemId,
    number: brief.number,
    details,
  });
  const sections = material
    ? workspaceSections.parse(material.brief.sections)
    : rights === 'serve'
      ? workspaceSections.parse(details.sections ?? [])
      : [];
  if (
    rights === 'serve' &&
    typeof details.statement === 'string' &&
    details.statement
  )
    sections.unshift({ title: '문제 지문', items: [details.statement] });
  const staff = workspaceStaffList.safeParse(details.staff);
  const deliverables = workspaceDeliverables.safeParse(details.deliverables);
  return {
    ...status(a),
    pinnedProblem: {
      ...brief,
      sections,
      ...(staff.success ? { staff: staff.data } : {}),
      ...(deliverables.success ? { deliverables: deliverables.data } : {}),
    },
  };
}

const normalize = (value: string) =>
  value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
const clarify = '확인하려는 업무 조건을 구체적으로 질문해 주세요.';

/** 질문에 든 주제가 가장 긴 조건을 고른다. 한 번에 한 가지만 답하고, 동률이면 출제자가 등록한 순서를 따른다. */
function findCondition(
  text: string,
  conditions: readonly Condition[],
): Condition | undefined {
  const question = normalize(text);
  let length = 0;
  let found: Condition | undefined;
  for (const condition of conditions) {
    for (const term of condition.topic.split(',').map(normalize)) {
      if (term.length > length && question.includes(term)) {
        length = term.length;
        found = condition;
      }
    }
  }
  return found;
}

const asksForSolution = (text: string): boolean =>
  /정답|모범답|풀이법|대신풀|채점|숨김|비공개|조건전부|모든조건|전부알려|풀이코드/u.test(
    normalize(text),
  );

export function respondToQuestion(
  text: string,
  request: string,
  conditions: readonly Condition[],
) {
  if (asksForSolution(text)) {
    return '풀이와 채점 정보는 제공하지 않아요. 요청한 업무의 조건에 관해 질문해 주세요.';
  }
  const condition = findCondition(text, conditions);
  if (condition) return condition.answer;
  const terms = text
    .split(/[\s?!,.]+/u)
    .map(normalize)
    .filter((term) => term.length >= 2);
  return (
    request
      .split(/\n|(?<=[.?!])\s+/u)
      .find((line) => terms.some((term) => normalize(line).includes(term))) ??
    clarify
  );
}

/** 담당자는 자기가 아는 조건만 답한다. 다른 담당자의 일이면 누가 아는지 알려 준다. */
export function respondAs(
  person: string | undefined,
  text: string,
  problem: {
    readonly request: string;
    readonly conditions: readonly Condition[];
    readonly staff: readonly WorkspaceStaff[];
  },
): string {
  const { request, conditions, staff } = problem;
  const self = staff.find(({ id }) => id === person) ?? staff[0];
  const owner = (condition: Condition) =>
    staff.find(({ id }) => id === condition.person) ?? staff[0];
  const own = conditions.filter((condition) => owner(condition) === self);
  const known = findCondition(text, own);
  const other =
    known || asksForSolution(text)
      ? undefined
      : findCondition(text, conditions);
  if (other && owner(other) !== self) {
    const { team, name } = owner(other);
    return `그건 제가 정확히 몰라요. ${[team, name].filter(Boolean).join(' ')} 님에게 물어봐 주세요.`;
  }
  return respondToQuestion(text, request, own);
}

export async function staffReply(
  db: Database,
  a: Attempt,
  text: string,
  person?: string,
): Promise<string> {
  const where = pinnedVersion(a);
  if (!where) return '현재 문제의 첫 요청문과 제공 자료를 확인해 주세요.';
  const [row] = await db
    .select({
      request: v.request,
      number: v.number,
      details: v.details,
      conditions: secret.conditions,
    })
    .from(v)
    .leftJoin(secret, eq(secret.versionId, v.id))
    .where(where);
  if (!row) return clarify;
  const staff = workspaceStaffList.safeParse(row.details.staff);
  const people = staff.success ? staff.data : [];
  const conditions = row.conditions?.length
    ? row.conditions
    : a.problemId === 'officeagent-documents' &&
        row.number === 2 &&
        row.details.origin === 'sphinx-brief' &&
        !people.length
      ? documentTopics
      : [];
  return fixedReply(text, person, {
    request: row.request,
    staff: people,
    conditions,
  });
}

export async function fixedReply(
  text: string,
  person: string | undefined,
  problem: Parameters<typeof respondAs>[2],
  route = selectTopic,
) {
  const { conditions, staff } = problem;
  if (asksForSolution(text)) return respondToQuestion(text, '', []);
  if (person && !staff.some((p) => p.id === person)) return clarify;
  if (!conditions.length) return respondToQuestion(text, problem.request, []);
  if (findCondition(text, conditions)) return respondAs(person, text, problem);
  const owner = staff.find((p) => p.id === person) ?? staff[0];
  const own = conditions.filter((c) =>
    c.person ? c.person === owner?.id : owner === staff[0],
  );
  if (!own.length) return clarify;
  const index = await route(
    text,
    own.map((c) => c.topic),
  );
  return (
    own[index]?.answer ??
    '등록된 안내에서 해당 조건을 확인할 수 없어요. 한 번에 한 가지 업무 조건을 질문해 주세요.'
  );
}
