import {
  IconFileCode,
  IconFileSpreadsheet,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import { useRef } from 'react';
import { Button, IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import type { StarterFile } from './authored-problem';
import { FieldNote } from './field-note';
import { MissingText } from './missing-text';

interface FileAdder {
  /** 버튼의 id */
  readonly id: string;
  readonly label: string;
  readonly onAdd: (files: readonly File[]) => void;
  /** 넣지 않았다고 알리는 말 */
  readonly missingText?: string | false;
}

interface ProblemFilesProps<Item extends StarterFile> {
  readonly title: string;
  readonly description: string;
  readonly files: readonly Item[];
  readonly onRemove: (file: Item) => void;
  readonly adders: readonly FileAdder[];
  /** 운영자가 고쳐 달라고 적은 것 */
  readonly ask?: string;
  readonly isReadOnly: boolean;
}

export function ProblemFiles<Item extends StarterFile>({
  title,
  description,
  files,
  onRemove,
  adders,
  ask,
  isReadOnly,
}: ProblemFilesProps<Item>) {
  return (
    <>
      <h3 className="title-part">{title}</h3>
      <p className="text-cell mt-[3px] leading-[1.65]">{description}</p>
      {ask !== undefined && <FieldNote>{ask}</FieldNote>}
      {files.length === 0 ? (
        <p className="my-3">아직 넣은 파일이 없습니다.</p>
      ) : (
        <ul className="my-3 divide-y divide-line border border-line bg-surface">
          {files.map((file) => (
            <li
              key={file.path}
              className="grid min-h-[62px] grid-cols-[20px_minmax(0,1fr)_36px] items-center gap-3 py-2 pr-1 pl-3.5"
            >
              <Icon
                icon={
                  file.path.endsWith('.csv')
                    ? IconFileSpreadsheet
                    : IconFileCode
                }
                size={19}
                className="text-muted"
              />
              <span>
                <strong className="block font-mono text-[0.875rem] font-semibold tracking-normal wrap-anywhere text-ink">
                  {file.path}
                </strong>
                <span className="text-caption">
                  {file.description}
                  {file.uploadId && ' · 검증 완료'}
                </span>
              </span>
              {!isReadOnly && (
                <IconButton
                  label={`${file.path} 빼기`}
                  onClick={() => onRemove(file)}
                >
                  <Icon icon={IconX} size={17} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {!isReadOnly && (
        <div className="flex flex-wrap items-start gap-2">
          {adders.map((adder) => (
            <AddFileButton key={adder.id} {...adder} />
          ))}
        </div>
      )}
    </>
  );
}

function AddFileButton({ id, label, onAdd, missingText }: FileAdder) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <Button id={id} size="small" onClick={() => inputRef.current?.click()}>
        <Icon icon={IconUpload} size={16} />
        {label}
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          onAdd([...(event.target.files ?? [])]);
          // 뺐던 파일을 다시 골라도 알아차리도록 비운다.
          event.target.value = '';
        }}
      />
      {missingText && <MissingText fieldId={id}>{missingText}</MissingText>}
    </div>
  );
}
