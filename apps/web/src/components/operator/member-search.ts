import type { AdminMemberQuery } from '@project-c/contracts';

/** 고르지 않은 조건은 주소에 넣지 않는다. */
export function toMemberSearch(query: AdminMemberQuery): URLSearchParams {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value) {
      search.set(name, value);
    }
  }
  return search;
}

export function getMembersHref(query: AdminMemberQuery): string {
  const search = toMemberSearch(query).toString();
  return search ? `/operator/members?${search}` : '/operator/members';
}
