'use client';

import type {
  AdminMember,
  AdminMemberQuery,
  AdminOrganization,
  MemberKind,
} from '@project-c/contracts';
import { useRouter } from 'next/navigation';
import { TextLink } from '../ui/button';
import { SelectMenu } from '../ui/select-menu';
import { getMembersHref } from './member-search';
import { PROVIDER_NAMES } from './provider-names';

const KIND_OPTIONS: readonly {
  readonly value: MemberKind;
  readonly label: string;
}[] = [
  { value: 'admin', label: '관리자' },
  { value: 'reviewer', label: '담당자' },
  { value: 'member', label: '일반 회원' },
];

const PROVIDER_OPTIONS: readonly {
  readonly value: AdminMember['provider'];
  readonly label: string;
}[] = [
  { value: 'google', label: PROVIDER_NAMES.google },
  { value: 'github', label: PROVIDER_NAMES.github },
];

const STATUS_OPTIONS = [
  { value: 'active', label: '이용 중' },
  { value: 'suspended', label: '이용 정지' },
] as const;

interface MemberFiltersProps {
  readonly query: AdminMemberQuery;
  readonly organizations: readonly AdminOrganization[];
}

/** 고른 조건은 주소에 남는다. 새로고침하거나 주소를 나눠도 같은 목록이 나온다. */
export function MemberFilters({ query, organizations }: MemberFiltersProps) {
  const router = useRouter();
  const { kind, provider, organizationId, status } = query;
  const isFiltered = Boolean(
    query.q || kind || provider || organizationId || status,
  );

  function change(filter: Partial<AdminMemberQuery>): void {
    router.push(getMembersHref({ ...query, ...filter }));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SelectMenu
        label="구분"
        options={KIND_OPTIONS}
        value={kind ?? null}
        onChange={(value) => change({ kind: value ?? undefined })}
      />
      <SelectMenu
        label="로그인"
        options={PROVIDER_OPTIONS}
        value={provider ?? null}
        onChange={(value) => change({ provider: value ?? undefined })}
      />
      <SelectMenu
        label="상태"
        options={STATUS_OPTIONS}
        value={status ?? null}
        onChange={(value) => change({ status: value ?? undefined })}
      />
      {organizations.length > 0 && (
        <SelectMenu
          label="기업"
          options={organizations.map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
          value={organizationId ?? null}
          onChange={(value) => change({ organizationId: value ?? undefined })}
        />
      )}
      {isFiltered && (
        <TextLink href="/operator/members" className="ms-2">
          필터 초기화
        </TextLink>
      )}
    </div>
  );
}
