import 'server-only';
import {
  type AdminMemberDetail,
  adminMemberDetailSchema,
  type AdminMemberQuery,
  type AdminMembers,
  adminMembersSchema,
  type AdminOrganizations,
  adminOrganizationsSchema,
  type AdminOverview,
  adminOverviewSchema,
  type AdminProblem,
  type AdminProblems,
  adminProblemSchema,
  adminProblemsSchema,
} from '@project-c/contracts';
import { toMemberSearch } from '@/components/operator/member-search';
import { fetchApi } from './api';

// requireAdmin으로 확인한 다음 부른다. API도 요청마다 관리자인지 다시 확인한다.

async function readJson(path: string): Promise<unknown> {
  const response = await fetchApi(path);
  if (!response.ok) {
    throw new Error(`운영 정보를 불러오지 못했습니다: ${response.status}`);
  }
  return response.json();
}

/** 주소의 ID가 없거나 형식이 틀렸으면 null이다. */
async function readFound(path: string): Promise<unknown> {
  const response = await fetchApi(path);
  if (response.status === 404 || response.status === 400) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`운영 정보를 불러오지 못했습니다: ${response.status}`);
  }
  return response.json();
}

export async function findOverview(): Promise<AdminOverview> {
  return adminOverviewSchema.parse(await readJson('/admin/overview'));
}

export async function findMembers(
  filter: AdminMemberQuery,
): Promise<AdminMembers> {
  const query = toMemberSearch(filter);
  return adminMembersSchema.parse(await readJson(`/admin/members?${query}`));
}

/** 없는 회원이면 null이다. */
export async function findMember(
  memberId: string,
): Promise<AdminMemberDetail | null> {
  const json = await readFound(
    `/admin/members/${encodeURIComponent(memberId)}`,
  );
  return json === null ? null : adminMemberDetailSchema.parse(json);
}

export async function findOrganizations(): Promise<
  AdminOrganizations['organizations']
> {
  return adminOrganizationsSchema.parse(await readJson('/admin/organizations'))
    .organizations;
}

export async function findProblemsToReview(): Promise<AdminProblems> {
  return adminProblemsSchema.parse(await readJson('/admin/problems'));
}

/** 없거나 아직 신청하지 않은 문제면 null이다. */
export async function findProblemToReview(
  problemId: string,
): Promise<AdminProblem | null> {
  const json = await readFound(
    `/admin/problems/${encodeURIComponent(problemId)}`,
  );
  return json === null ? null : adminProblemSchema.parse(json);
}
