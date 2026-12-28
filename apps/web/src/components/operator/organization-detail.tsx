'use client';

import type {
  AdminMember,
  AdminOrganization,
  OrganizationInput,
} from '@project-c/contracts';
import { IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button, IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { Toast } from '../ui/toast';
import {
  findOrganizationIssues,
  focusFirstIssue,
  OrganizationFields,
} from './organization-fields';
import { OrganizationPreview } from './organization-preview';
import {
  getReviewerPath,
  RemoveReviewerDialog,
  type ReviewerTarget,
} from './remove-reviewer-dialog';
import { MemberIdentity, ReviewerPicker } from './reviewer-picker';
import { useAdminAction } from './use-admin-action';

interface OrganizationDetailProps {
  readonly organization: AdminOrganization;
  readonly otherNames: readonly string[];
}

/** 정보는 저장을 눌러야 바뀌고, 담당자는 누르는 즉시 바뀐다. */
export function OrganizationDetail({
  organization,
  otherNames,
}: OrganizationDetailProps) {
  const { id, name, contact, reviewers } = organization;
  const { isSending, toast, hideToast, send } = useAdminAction();
  const [values, setValues] = useState<OrganizationInput>({ name, contact });
  const [hasTried, setHasTried] = useState(false);
  const [removing, setRemoving] = useState<ReviewerTarget | null>(null);
  const issues = findOrganizationIssues(values);
  const isDirty =
    values.name.trim() !== name || values.contact.trim() !== contact;

  async function save(): Promise<void> {
    setHasTried(true);
    if (focusFirstIssue(issues) || isSending) {
      return;
    }
    await send({
      method: 'PUT',
      path: `/organizations/${id}`,
      body: values,
      doneText: '기업 정보를 저장했어요.',
    });
  }

  async function addReviewer(member: AdminMember): Promise<void> {
    await send({
      method: 'PUT',
      path: getReviewerPath({ organizationId: id, userId: member.id }),
      doneText: `${member.name} 님을 담당자로 등록했어요.`,
    });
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
    <div className="grid grid-cols-[minmax(0,1fr)_372px] items-start gap-x-14 gap-y-10 max-lg:grid-cols-1">
      <div className="grid gap-12">
        <section aria-labelledby="organization-reviewers">
          <h2 id="organization-reviewers" className="title-studio">
            담당자 {reviewers.length}명
          </h2>
          <p className="mt-[5px] mb-[18px] leading-[1.65]">
            담당자는 이 기업의 시험, 지원자 기록, 영상을 볼 수 있습니다.
            추가하거나 빼면 바로 적용됩니다.
          </p>
          {reviewers.length > 0 && (
            <ul className="mb-6 divide-y divide-line rounded-panel border border-line bg-surface px-4">
              {reviewers.map((reviewer) => (
                <li
                  key={reviewer.id}
                  className="flex items-center justify-between gap-4 py-2.5"
                >
                  <MemberIdentity member={reviewer} />
                  <IconButton
                    label={`${reviewer.name} 담당자에서 빼기`}
                    onClick={() =>
                      setRemoving({
                        userId: reviewer.id,
                        userName: reviewer.name,
                        organizationId: id,
                        organizationName: name,
                      })
                    }
                  >
                    <Icon icon={IconX} size={17} />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          <ReviewerPicker
            pickedIds={reviewers.map((reviewer) => reviewer.id)}
            isDisabled={isSending}
            onPick={(member) => void addReviewer(member)}
          />
        </section>
        <form
          noValidate
          aria-labelledby="organization-info"
          onSubmit={(event) => {
            event.preventDefault();
            save().catch(reportError);
          }}
        >
          <h2 id="organization-info" className="title-studio mb-[18px]">
            기업 정보
          </h2>
          <OrganizationFields
            values={values}
            issues={hasTried ? issues : {}}
            otherNames={otherNames}
            onChange={setValues}
          />
          <div className="mt-6 flex items-center justify-end gap-4">
            {isDirty && (
              <span className="text-cell">저장하지 않은 내용이 있습니다</span>
            )}
            <Button
              type="submit"
              variant="primary"
              disabled={!isDirty || isSending}
            >
              저장하기
            </Button>
          </div>
        </form>
      </div>
      <div className="sticky top-6 max-lg:static">
        <OrganizationPreview values={values} />
      </div>
      <RemoveReviewerDialog
        target={removing}
        isSending={isSending}
        onClose={() => setRemoving(null)}
        onConfirm={(target) => void removeReviewer(target)}
      />
      <Toast message={toast} onHide={hideToast} />
    </div>
  );
}
