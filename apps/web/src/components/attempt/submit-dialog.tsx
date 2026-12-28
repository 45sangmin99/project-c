import { IconAlertTriangle, IconFileText } from '@tabler/icons-react';
import { useId, useState } from 'react';
import type { Attachment } from '../solver/submission-files';
import {
  submissionError,
  type SubmissionField,
} from '../solver/submission-fields';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, FormLayout, TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { ActionRow, Note } from '../ui/layout';
import { SubmissionInput } from './submission-input';
import styles from './submit-dialog.module.css';

interface SubmitDialogProps {
  readonly isOpen?: boolean;
  readonly hasQuestions?: boolean;
  readonly hasError?: boolean;
  readonly files: readonly {
    readonly path: string;
    readonly modified?: string;
  }[];
  readonly fields?: readonly SubmissionField[];
  readonly responses?: Readonly<Record<string, string>>;
  readonly upload?: {
    readonly items: readonly Attachment[];
    readonly onAdd: (files: File[]) => void;
    readonly onRemove: (item: Attachment) => void;
    readonly isBusy: boolean;
    readonly hasError: boolean;
  };
  readonly missing: readonly string[];
  readonly onChange?: (label: string, value: string) => void;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}

export function SubmitDialog({
  isOpen = true,
  hasQuestions = true,
  hasError,
  files,
  fields = [],
  upload,
  responses = {},
  missing,
  onChange,
  onClose,
  onSubmit,
}: SubmitDialogProps) {
  const id = useId();
  const [showErrors, setShowErrors] = useState(false);
  const errors = fields.map((field) =>
    submissionError(field, responses[field.label] ?? ''),
  );
  return (
    <Dialog
      title={fields.length ? '과제 제출' : '제출할 파일을 확인해 주세요'}
      isOpen={isOpen}
      onClose={onClose}
      canClose={!upload?.isBusy}
    >
      <FormLayout
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (upload?.isBusy) return;
          const firstError = errors.findIndex(Boolean);
          if (firstError >= 0) {
            setShowErrors(true);
            document.getElementById(id + firstError)?.focus();
            return;
          }
          onSubmit();
        }}
      >
        {fields.map((field, index) => {
          const key = id + index;
          const error = showErrors ? errors[index] : '';
          return (
            <div key={field.label}>
              <SubmissionInput
                id={key}
                field={field}
                value={responses[field.label] ?? ''}
                disabled={upload?.isBusy}
                error={error}
                onChange={(value) => onChange?.(field.label, value)}
              />
              {error && (
                <p role="alert" id={key + '-error'} className="text-red-hover">
                  {error}
                </p>
              )}
            </div>
          );
        })}
        {upload && (
          <div>
            <Field label="파일 첨부">
              <TextInput
                type="file"
                multiple
                disabled={upload.isBusy}
                onChange={(event) => {
                  upload.onAdd(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = '';
                }}
              />
            </Field>
            {upload.items.length > 0 && (
              <ul className={styles.files}>
                {upload.items.map((item) => (
                  <li key={item.key}>
                    <span className={styles.name}>{item.name}</span>
                    <Button
                      disabled={upload.isBusy}
                      aria-label={item.name + ' 첨부 취소'}
                      size="small"
                      onClick={() => upload.onRemove(item)}
                    >
                      삭제
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {upload.hasError && (
              <p role="alert" className="text-red-hover">
                첨부 파일을 변경하지 못했습니다. 브라우저 저장 공간을 확인해
                주세요.
              </p>
            )}
          </div>
        )}
        {missing.length > 0 && (
          <Note icon={IconAlertTriangle}>
            확인할 제출물 · {missing.join(', ')}
          </Note>
        )}
        {files.length > 0 && (
          <ul className={styles.files}>
            {files.map(({ path, modified }) => (
              <li key={path}>
                <Icon icon={IconFileText} size={17} />
                {path}
                {modified && <small>{modified}</small>}
              </li>
            ))}
          </ul>
        )}
        <p className="text-chat text-muted">
          제출 후에는 파일을 변경할 수 없습니다.
          {upload && ' 첨부 파일은 이 브라우저에만 저장됩니다.'}
          {hasQuestions && ' 이어서 10분 동안 질문 5개에 답합니다.'}
        </p>
        {hasError && (
          <p role="alert" className="text-red-hover">
            제출 기록을 저장하지 못했습니다. 연결과 저장 공간을 확인하고 다시
            제출하세요.
          </p>
        )}
        <ActionRow>
          <Button disabled={upload?.isBusy} onClick={onClose}>
            계속 작업하기
          </Button>
          <Button variant="primary" type="submit" disabled={upload?.isBusy}>
            제출하기
          </Button>
        </ActionRow>
      </FormLayout>
    </Dialog>
  );
}
