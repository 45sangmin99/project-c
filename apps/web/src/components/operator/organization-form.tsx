'use client';

import {
  type AdminMember,
  type CreateOrganization,
  createdSchema,
  MAX_NEW_REVIEWERS,
  type OrganizationInput,
} from '@project-c/contracts';
import { IconX } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonLink, IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { Toast } from '../ui/toast';
import {
  findOrganizationIssues,
  focusFirstIssue,
  OrganizationFields,
} from './organization-fields';
import { OrganizationPreview } from './organization-preview';
import { MemberIdentity, ReviewerPicker } from './reviewer-picker';
import { useAdminAction } from './use-admin-action';

interface OrganizationFormProps {
  /** 이미 등록한 기업의 이름 */
  readonly otherNames: readonly string[];
}

/** 기업의 정보와 담당자를 한 번에 등록한다. */
export function OrganizationForm({ otherNames }: OrganizationFormProps) {
  const router = useRouter();
  const { isSending, toast, hideToast, send } = useAdminAction();
  const [values, setValues] = useState<OrganizationInput>({
    name: '',
    contact: '',
  });
  const [reviewers, setReviewers] = useState<readonly AdminMember[]>([]);
  /** 등록하려고 했을 때부터 고칠 것을 표시한다. */
  const [hasTried, setHasTried] = useState(false);
  const issues = findOrganizationIssues(values);

  async function create(): Promise<void> {
    setHasTried(true);
    if (focusFirstIssue(issues) || isSending) {
      return;
    }
    const body: CreateOrganization = {
      ...values,
      reviewerIds: reviewers.map(({ id }) => id),
    };
    const response = await send({
      method: 'POST',
      path: '/organizations',
      body,
      doneText: '기업을 등록했어요.',
    });
    if (response) {
      const { id } = createdSchema.parse(await response.json());
      router.push(`/operator/organizations/${id}`);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        create().catch(reportError);
      }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_372px] items-start gap-x-14 gap-y-10 max-lg:grid-cols-1">
        <div className="grid gap-12">
          <section aria-labelledby="organization-info">
            <h2 id="organization-info" className="title-studio mb-[18px]">
              기업 정보
            </h2>
            <OrganizationFields
              values={values}
              issues={hasTried ? issues : {}}
              otherNames={otherNames}
              onChange={setValues}
            />
          </section>
          <section aria-labelledby="organization-reviewers">
            <h2 id="organization-reviewers" className="title-studio">
              담당자 {reviewers.length}명
            </h2>
            <p className="mt-[5px] mb-[18px] leading-[1.65]">
              담당자는 이 기업의 시험, 지원자 기록, 영상을 볼 수 있습니다. 아직
              로그인하지 않은 사람은 등록한 뒤에 추가할 수 있습니다.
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
                      label={`${reviewer.name} 빼기`}
                      onClick={() =>
                        setReviewers(
                          reviewers.filter(({ id }) => id !== reviewer.id),
                        )
                      }
                    >
                      <Icon icon={IconX} size={17} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            <ReviewerPicker
              pickedIds={reviewers.map(({ id }) => id)}
              isDisabled={reviewers.length >= MAX_NEW_REVIEWERS}
              onPick={(member) => setReviewers([...reviewers, member])}
            />
          </section>
        </div>
        <div className="sticky top-6 max-lg:static">
          <OrganizationPreview values={values} />
        </div>
      </div>
      <div className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-ink pt-[22px]">
        <p className="text-cell">
          {reviewers.length > 0
            ? `등록하면 담당자 ${reviewers.length}명이 바로 기업 화면을 볼 수 있습니다.`
            : '담당자 없이 등록하면 아무도 이 기업의 화면을 볼 수 없습니다.'}
        </p>
        <div className="flex flex-wrap gap-[9px]">
          <ButtonLink href="/operator/organizations" size="large">
            취소
          </ButtonLink>
          <Button
            type="submit"
            size="large"
            variant="primary"
            disabled={isSending}
          >
            기업 등록
          </Button>
        </div>
      </div>
      <Toast message={toast} onHide={hideToast} />
    </form>
  );
}
