import {
  hasReachableContact,
  ORGANIZATION_TEXT_LIMITS,
  type OrganizationInput,
} from '@project-c/contracts';
import { FieldError } from '../company/field-error';
import { TextInput } from '../ui/fields';

const FIELD_IDS = {
  name: 'organization-name',
  contact: 'organization-contact',
} as const;

export type OrganizationIssues = Partial<
  Readonly<Record<keyof OrganizationInput, string>>
>;

export function findOrganizationIssues({
  name,
  contact,
}: OrganizationInput): OrganizationIssues {
  return {
    ...(name.trim() === '' && { name: '기업 이름을 적어 주세요.' }),
    ...(!hasReachableContact(contact) && {
      contact: '지원자가 연락할 수 있는 이메일이나 전화번호를 적어 주세요.',
    }),
  };
}

/** 고칠 것이 있으면 첫 칸으로 초점을 옮기고 true를 돌려준다. */
export function focusFirstIssue(issues: OrganizationIssues): boolean {
  const field = (['name', 'contact'] as const).find((key) => issues[key]);
  if (field) {
    document.getElementById(FIELD_IDS[field])?.focus();
  }
  return field !== undefined;
}

interface OrganizationFieldsProps {
  readonly values: OrganizationInput;
  readonly issues: OrganizationIssues;
  /** 이미 등록한 다른 기업의 이름 */
  readonly otherNames: readonly string[];
  readonly onChange: (values: OrganizationInput) => void;
}

export function OrganizationFields({
  values,
  issues,
  otherNames,
  onChange,
}: OrganizationFieldsProps) {
  const { name, contact } = values;
  const isRepeated = otherNames.includes(name.trim());
  return (
    <div className="grid gap-6">
      <div>
        <label
          htmlFor={FIELD_IDS.name}
          className="label-field mb-[7px] block text-ink"
        >
          기업 이름
        </label>
        <TextInput
          id={FIELD_IDS.name}
          value={name}
          maxLength={ORGANIZATION_TEXT_LIMITS.name}
          autoComplete="off"
          placeholder="예: 가온소프트"
          aria-invalid={issues.name !== undefined}
          aria-describedby={`${FIELD_IDS.name}-error ${FIELD_IDS.name}-help`}
          className="text-[1.125rem]! font-semibold!"
          onChange={(event) =>
            onChange({ ...values, name: event.target.value })
          }
        />
        <FieldError id={`${FIELD_IDS.name}-error`}>{issues.name}</FieldError>
        <p
          id={`${FIELD_IDS.name}-help`}
          role="status"
          className="text-cell mt-[7px] empty:hidden"
        >
          {isRepeated &&
            '같은 이름으로 등록한 기업이 있습니다. 다른 기업이면 지점이나 부서처럼 구분할 말을 붙여 주세요.'}
        </p>
      </div>
      <div>
        <label
          htmlFor={FIELD_IDS.contact}
          className="label-field mb-[7px] block text-ink"
        >
          지원자 문의처
        </label>
        <TextInput
          id={FIELD_IDS.contact}
          value={contact}
          maxLength={ORGANIZATION_TEXT_LIMITS.contact}
          autoComplete="off"
          placeholder="예: 채용팀 recruit@example.com"
          aria-invalid={issues.contact !== undefined}
          aria-describedby={`${FIELD_IDS.contact}-error ${FIELD_IDS.contact}-help`}
          onChange={(event) =>
            onChange({ ...values, contact: event.target.value })
          }
        />
        <FieldError id={`${FIELD_IDS.contact}-error`}>
          {issues.contact}
        </FieldError>
        <p
          id={`${FIELD_IDS.contact}-help`}
          className="text-cell mt-[7px] leading-[1.65] text-muted"
        >
          시험에 문제가 생겼을 때 지원자가 연락할 곳입니다. 개인 번호보다
          채용팀의 대표 연락처가 좋습니다.
        </p>
      </div>
    </div>
  );
}
