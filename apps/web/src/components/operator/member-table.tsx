'use client';

import type { AdminMember, AdminOrganization } from '@project-c/contracts';
import { IconShield, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { formatKoreanTime } from '@/lib/korean-time';
import { Button, ButtonLink, IconButton } from '../ui/button';
import { Chip } from '../ui/chip';
import { DataTable } from '../ui/data-table';
import { Dialog } from '../ui/dialog';
import { Field, Select } from '../ui/fields';
import { Icon } from '../ui/icon';
import { ActionRow } from '../ui/layout';
import { Toast } from '../ui/toast';
import { PROVIDER_NAMES } from './provider-names';
import {
  getReviewerPath,
  RemoveReviewerDialog,
  type ReviewerTarget,
} from './remove-reviewer-dialog';
import { useAdminAction } from './use-admin-action';

interface MemberTableProps {
  readonly members: readonly AdminMember[];
  readonly organizations: readonly AdminOrganization[];
}

export function MemberTable({ members, organizations }: MemberTableProps) {
  const { isSending, toast, hideToast, send } = useAdminAction();
  /** 담당자로 등록하고 있는 회원. 없으면 창을 닫는다. */
  const [adding, setAdding] = useState<AdminMember | null>(null);
  const [removing, setRemoving] = useState<ReviewerTarget | null>(null);

  async function addReviewer(
    member: AdminMember,
    organizationId: string,
  ): Promise<void> {
    await send({
      method: 'PUT',
      path: getReviewerPath({ organizationId, userId: member.id }),
      doneText: `${member.name} 님을 담당자로 등록했어요.`,
    });
    setAdding(null);
  }

  async function removeReviewer(target: ReviewerTarget): Promise<void> {
    await send({
      method: 'DELETE',
      path: getReviewerPath(target),
      doneText: `${target.userName} 님을 담당자에서 뺐어요.`,
    });
    setRemoving(null);
  }

  return (
    <>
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
            <th scope="col">
              <span className="visually-hidden">할 일</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              onAdd={() => setAdding(member)}
              onRemove={setRemoving}
            />
          ))}
        </tbody>
      </DataTable>
      <Dialog
        title="담당자로 등록"
        isOpen={adding !== null}
        onClose={() => setAdding(null)}
      >
        {adding && (
          <AddReviewerForm
            member={adding}
            organizations={organizations.filter(
              ({ id }) => !adding.organizations.some((own) => own.id === id),
            )}
            isSending={isSending}
            onCancel={() => setAdding(null)}
            onSubmit={(organizationId) =>
              void addReviewer(adding, organizationId)
            }
          />
        )}
      </Dialog>
      <RemoveReviewerDialog
        target={removing}
        isSending={isSending}
        onClose={() => setRemoving(null)}
        onConfirm={(target) => void removeReviewer(target)}
      />
      <Toast message={toast} onHide={hideToast} />
    </>
  );
}

interface MemberRowProps {
  readonly member: AdminMember;
  readonly onAdd: () => void;
  readonly onRemove: (target: ReviewerTarget) => void;
}

function MemberRow({ member, onAdd, onRemove }: MemberRowProps) {
  const { id, name, provider, isAdmin, joinedAt, organizations } = member;
  const joinedText = joinedAt ? formatKoreanTime(joinedAt) : '기록 없음';
  const organizationList = organizations.length > 0 && (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {organizations.map((organization) => (
        <li key={organization.id} className="flex items-center gap-1">
          {organization.name}
          <IconButton
            label={`${name}, ${organization.name} 담당자에서 빼기`}
            isCompact
            onClick={() =>
              onRemove({
                userId: id,
                userName: name,
                organizationId: organization.id,
                organizationName: organization.name,
              })
            }
          >
            <Icon icon={IconX} size={15} />
          </IconButton>
        </li>
      ))}
    </ul>
  );
  return (
    <tr className="hover:bg-row-hover">
      <td>
        <span className="flex items-center gap-2 whitespace-nowrap">
          <strong>{name}</strong>
          {isAdmin && <Chip icon={IconShield}>관리자</Chip>}
        </span>
        {/* 이름이 같은 사람을 구별할 수 있게 한다. */}
        <small className="font-mono text-muted" title={id}>
          {id.slice(0, 8)}
        </small>
        {/* 좁은 화면에서는 가운데 열을 감추고 이름 아래에 보여 준다. */}
        <div className="text-caption mt-1 grid gap-0.5 whitespace-normal md:hidden">
          <span>{PROVIDER_NAMES[provider]}</span>
          <span>{joinedText}</span>
          {organizationList}
        </div>
      </td>
      <td className="max-md:hidden">{PROVIDER_NAMES[provider]}</td>
      <td className="tabular-nums max-md:hidden">{joinedText}</td>
      <td className="max-md:hidden">{organizationList}</td>
      <td className="text-end">
        <Button
          size="small"
          onClick={onAdd}
          aria-label={`${name} 담당자로 등록`}
        >
          담당자로 등록
        </Button>
      </td>
    </tr>
  );
}

interface AddReviewerFormProps {
  readonly member: AdminMember;
  /** 아직 담당하지 않는 기업 */
  readonly organizations: readonly AdminOrganization[];
  readonly isSending: boolean;
  readonly onCancel: () => void;
  readonly onSubmit: (organizationId: string) => void;
}

function AddReviewerForm({
  member,
  organizations,
  isSending,
  onCancel,
  onSubmit,
}: AddReviewerFormProps) {
  const [organizationId, setOrganizationId] = useState('');
  if (organizations.length === 0) {
    return (
      <>
        <p>등록할 수 있는 기업이 없습니다. 기업을 먼저 등록해 주세요.</p>
        <ActionRow>
          <Button onClick={onCancel}>닫기</Button>
          <ButtonLink href="/operator/organizations" variant="primary">
            기업 등록하러 가기
          </ButtonLink>
        </ActionRow>
      </>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(organizationId);
      }}
    >
      <p className="mb-4">
        {member.name} 님({PROVIDER_NAMES[member.provider]})이 고른 기업의 시험,
        지원자 기록, 영상을 볼 수 있게 됩니다.
      </p>
      <Field label="기업">
        <Select
          required
          value={organizationId}
          onChange={(event) => setOrganizationId(event.target.value)}
        >
          <option value="" disabled>
            기업을 골라 주세요
          </option>
          {organizations.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <ActionRow>
        <Button onClick={onCancel}>취소</Button>
        <Button type="submit" variant="primary" disabled={isSending}>
          등록하기
        </Button>
      </ActionRow>
    </form>
  );
}
