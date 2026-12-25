import type { FormAction } from '@/lib/form-action';
import { Button } from '../ui/button';
import { Field, FieldRow, FormLayout, Select, TextInput } from '../ui/fields';
import { ActionRow, Note } from '../ui/layout';

interface ExamFormOption {
  readonly value: string;
  readonly label: string;
}

interface ExamFormProps {
  readonly problems: readonly ExamFormOption[];
  /** 모든 지원자가 쓸 수 있는 모델 */
  readonly models: readonly ExamFormOption[];
  /** name, problem, startsOn, endsOn, model을 보낸다. */
  readonly action: FormAction;
  readonly onCancel: () => void;
}

export function ExamForm({
  problems,
  models,
  action,
  onCancel,
}: ExamFormProps) {
  return (
    <FormLayout action={action}>
      <Field label="시험 이름">
        <TextInput name="name" required maxLength={60} />
      </Field>
      <Field label="문제">
        <Select name="problem" required>
          {problems.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <FieldRow>
        <Field label="시작">
          <TextInput type="date" name="startsOn" required />
        </Field>
        <Field label="마감">
          <TextInput type="date" name="endsOn" required />
        </Field>
      </FieldRow>
      <Field label="사용할 모델">
        <Select name="model" required>
          {models.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Note>
        모든 지원자가 같은 모델을 씁니다. 지원자는 본인 계정과 비용으로 AI
        도구를 사용합니다.
      </Note>
      <ActionRow>
        <Button onClick={onCancel}>취소</Button>
        <Button type="submit" variant="primary">
          시험 만들기
        </Button>
      </ActionRow>
    </FormLayout>
  );
}
