import 'server-only';
import {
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
import { fetchApi } from './api';

// requireAdmin으로 확인한 다음 부른다. API도 요청마다 관리자인지 다시 확인한다.

async function readJson(path: string): Promise<unknown> {
  const response = await fetchApi(path);
  if (!response.ok) {
    throw new Error(`운영 정보를 불러오지 못했습니다: ${response.status}`);
  }
  return response.json();
}

export async function findOverview(): Promise<AdminOverview> {
  return adminOverviewSchema.parse(await readJson('/admin/overview'));
}

export async function findMembers(name: string): Promise<AdminMembers> {
  const query = new URLSearchParams({ q: name });
  return adminMembersSchema.parse(await readJson(`/admin/members?${query}`));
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
  const response = await fetchApi(
    `/admin/problems/${encodeURIComponent(problemId)}`,
  );
  if (response.status === 404 || response.status === 400) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`문제를 불러오지 못했습니다: ${response.status}`);
  }
  return adminProblemSchema.parse(await response.json());
}
