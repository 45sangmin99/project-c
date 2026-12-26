import { IconAlertTriangle, IconFileText } from '@tabler/icons-react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { ActionRow, Note } from '../ui/layout';
import styles from './submit-dialog.module.css';

interface SubmittedFile {
  readonly path: string;
  /** 예: 2분 전 수정 */
  readonly modified: string;
}

interface SubmitDialogProps {
  readonly isOpen: boolean;
  readonly hasError?: boolean;
  readonly files: readonly SubmittedFile[];
  /** 아직 만들지 않은 제출물의 이름. 빠진 것이 있어도 제출할 수 있다. */
  readonly missing: readonly string[];
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}

export function SubmitDialog({
  isOpen,
  hasError,
  files,
  missing,
  onClose,
  onSubmit,
}: SubmitDialogProps) {
  return (
    <Dialog
      title="제출할 파일을 확인해 주세요"
      isOpen={isOpen}
      onClose={onClose}
    >
      <p>
        제출한 뒤에는 파일을 바꿀 수 없습니다. 이어서 10분 동안 질문 5개에
        답합니다.
      </p>
      {hasError && (
        <p role="alert" className="text-red-hover">
          브라우저에 제출 기록을 저장하지 못했습니다. 저장 공간을 확인하고 다시
          제출하세요.
        </p>
      )}
      {missing.length > 0 && (
        <div className={styles.missing}>
          <Note icon={IconAlertTriangle}>
            확인할 제출물 · {missing.join(', ')}
          </Note>
        </div>
      )}
      {files.length > 0 && (
        <ul className={styles.files}>
          {files.map((file) => (
            <li key={file.path}>
              <Icon icon={IconFileText} size={17} />
              {file.path}
              <small>{file.modified}</small>
            </li>
          ))}
        </ul>
      )}
      <ActionRow>
        <Button onClick={onClose}>계속 작업하기</Button>
        <Button variant="primary" onClick={onSubmit}>
          제출하기
        </Button>
      </ActionRow>
    </Dialog>
  );
}
