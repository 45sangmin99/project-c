'use client';

import {
  type AdminOrganization,
  ORGANIZATION_TEXT_LIMITS,
  type OrganizationInput,
} from '@project-c/contracts';
import { IconPlus, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button, IconButton, TextLink } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, FormLayout, TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { ActionRow, EmptyState } from '../ui/layout';
import { Toast } from '../ui/toast';
import { PROVIDER_NAMES } from './provider-names';
import {
  getReviewerPath,
  RemoveReviewerDialog,
  type ReviewerTarget,
} from './remove-reviewer-dialog';
import { useAdminAction } from './use-admin-action';

interface OrganizationListProps {
  readonly organizations: readonly AdminOrganization[];
}

export function OrganizationList({ organizations }: OrganizationListProps) {
  const { isSending, toast, hideToast, send } = useAdminAction();
  /** 고치고 있는 기업. 새로 등록하면 'new', 창을 닫으면 null이다. */
  const [editing, setEditing] = useState<AdminOrganization | 'new' | null>(
    null,
  );
  const [removing, setRemoving] = useState<ReviewerTarget | null>(null);

  async function save(input: OrganizationInput): Promise<void> {
    const isSaved = await (editing === null || editing === 'new'
      ? send({
          method: 'POST',
          path: '/organizations',
          body: input,
          doneText: `${input.name.trim()}을(를) 등록했어요.`,
        })
      : send({
          method: 'PUT',
          path: `/organizations/${editing.id}`,
          body: input,
          doneText: '기업 정보를 고쳤어요.',
        }));
    // 실패하면 적은 내용이 사라지지 않게 창을 열어 둔다.
    if (isSaved) {
      setEditing(null);
    }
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
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <h1 className="title-page">기업</h1>
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Icon icon={IconPlus} size={17} />
          기업 등록
        </Button>
      </div>
      {organizations.length > 0 ? (
        <ul className="mt-7 border-b border-line">
          {organizations.map((organization) => (
            <OrganizationRow
              key={organization.id}
              organization={organization}
              onEdit={() => setEditing(organization)}
              onRemove={setRemoving}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          title="등록한 기업이 없어요"
          description="기업을 등록하고, 회원 화면에서 그 기업의 담당자를 정해 주세요."
        />
      )}
      <Dialog
        title={editing === 'new' ? '기업 등록' : '기업 정보 수정'}
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing !== null && (
          <OrganizationForm
            initial={editing === 'new' ? { name: '', contact: '' } : editing}
            submitLabel={editing === 'new' ? '등록하기' : '저장하기'}
            isSending={isSending}
            onCancel={() => setEditing(null)}
            onSubmit={(input) => void save(input)}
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

interface OrganizationRowProps {
  readonly organization: AdminOrganization;
  readonly onEdit: () => void;
  readonly onRemove: (target: ReviewerTarget) => void;
}

function OrganizationRow({
  organization,
  onEdit,
  onRemove,
}: OrganizationRowProps) {
  const { id, name, contact, examCount, reviewers } = organization;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] items-start gap-x-8 gap-y-4 border-t border-line py-5 max-md:grid-cols-1">
      <div>
        <h2 className="title-sub">{name}</h2>
        <p className="text-cell mt-1">{contact}</p>
        <p className="text-cell">시험 {examCount}개</p>
      </div>
      <div>
        <h3 className="label-field">담당자 {reviewers.length}명</h3>
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          {reviewers.map((reviewer) => (
            <li key={reviewer.id} className="flex items-center gap-1">
              {reviewer.name}
              <span className="text-caption">
                {PROVIDER_NAMES[reviewer.provider]}
              </span>
              <IconButton
                label={`${reviewer.name}, ${name} 담당자에서 빼기`}
                isCompact
                onClick={() =>
                  onRemove({
                    userId: reviewer.id,
                    userName: reviewer.name,
                    organizationId: id,
                    organizationName: name,
                  })
                }
              >
                <Icon icon={IconX} size={15} />
              </IconButton>
            </li>
          ))}
        </ul>
        <TextLink href="/operator/members">회원에서 담당자 찾기</TextLink>
      </div>
      <Button size="small" onClick={onEdit} aria-label={`${name} 정보 수정`}>
        수정
      </Button>
    </li>
  );
}

interface OrganizationFormProps {
  readonly initial: OrganizationInput;
  readonly submitLabel: string;
  readonly isSending: boolean;
  readonly onCancel: () => void;
  readonly onSubmit: (input: OrganizationInput) => void;
}

function OrganizationForm({
  initial,
  submitLabel,
  isSending,
  onCancel,
  onSubmit,
}: OrganizationFormProps) {
  const [name, setName] = useState(initial.name);
  const [contact, setContact] = useState(initial.contact);
  const isReady = name.trim() !== '' && contact.trim() !== '';
  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        if (isReady) {
          onSubmit({ name, contact });
        }
      }}
    >
      <Field label="기업 이름">
        <TextInput
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={ORGANIZATION_TEXT_LIMITS.name}
          autoComplete="off"
        />
      </Field>
      <Field label="채용 담당자의 연락처">
        <TextInput
          required
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          maxLength={ORGANIZATION_TEXT_LIMITS.contact}
          autoComplete="off"
        />
      </Field>
      <p className="text-cell">
        두 값은 응시 링크를 연 지원자에게 보입니다. 연락처에는 이메일이나 전화
        번호를 적어 주세요.
      </p>
      <ActionRow>
        <Button onClick={onCancel}>취소</Button>
        <Button
          type="submit"
          variant="primary"
          disabled={isSending || !isReady}
        >
          {submitLabel}
        </Button>
      </ActionRow>
    </FormLayout>
  );
}
