import type { AdminMember } from '@project-c/contracts';
import { IconBan, IconShield } from '@tabler/icons-react';
import Link from 'next/link';
import { formatKoreanTime } from '@/lib/korean-time';
import { TextLink } from '../ui/button';
import { Chip } from '../ui/chip';
import { DataTable } from '../ui/data-table';
import { PROVIDER_NAMES } from './provider-names';

interface MemberTableProps {
  readonly members: readonly AdminMember[];
}

/** 담당자는 기업의 관리 페이지에서 넣고 뺀다. 여기서는 그 페이지로 가는 링크만 보여 준다. */
export function MemberTable({ members }: MemberTableProps) {
  return (
    <DataTable caption="회원">
      <thead>
        <tr>
          <th scope="col">이름</th>
          <th scope="col" className="max-md:hidden">
            로그인
          </th>
          <th scope="col" className="max-md:hidden">
            가입
          </th>
          <th scope="col" className="w-full max-md:hidden">
            담당하는 기업
          </th>
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <MemberRow key={member.id} member={member} />
        ))}
      </tbody>
    </DataTable>
  );
}

interface MemberRowProps {
  readonly member: AdminMember;
}

function MemberRow({ member }: MemberRowProps) {
  const { id, name, provider, joinedAt, organizations } = member;
  const joinedText = joinedAt ? formatKoreanTime(joinedAt) : '기록 없음';
  const organizationList = organizations.length > 0 && (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {organizations.map((organization) => (
        <li key={organization.id}>
          <TextLink href={`/operator/organizations/${organization.id}`}>
            {organization.name}
          </TextLink>
        </li>
      ))}
    </ul>
  );
  return (
    <tr className="hover:bg-row-hover">
      <td>
        <span className="flex items-center gap-2 whitespace-nowrap">
          <Link href={`/operator/members/${id}`} className="hover:underline">
            <strong>{name}</strong>
          </Link>
          <MemberChips member={member} />
        </span>
        {/* 이름이 같은 사람을 구별할 수 있게 한다. */}
        <small className="font-mono text-muted" title={id}>
          {id.slice(0, 8)}
        </small>
        {/* 좁은 화면에서는 나머지 열을 감추고 이름 아래에 보여 준다. */}
        <div className="text-caption mt-1 grid gap-0.5 whitespace-normal md:hidden">
          <span>{PROVIDER_NAMES[provider]}</span>
          <span>{joinedText}</span>
          {organizationList}
        </div>
      </td>
      <td className="max-md:hidden">{PROVIDER_NAMES[provider]}</td>
      <td className="tabular-nums max-md:hidden">{joinedText}</td>
      <td className="max-md:hidden">{organizationList}</td>
    </tr>
  );
}

/** 관리자이거나 이용을 정지한 회원이면 표시한다. */
export function MemberChips({
  member: { isAdmin, isSuspended },
}: MemberRowProps) {
  return (
    <>
      {isAdmin && <Chip icon={IconShield}>관리자</Chip>}
      {isSuspended && (
        <Chip icon={IconBan} tone="failed">
          이용 정지
        </Chip>
      )}
    </>
  );
}
