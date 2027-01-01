import { IconCheck } from '@tabler/icons-react';
import { useWork } from './ade-context';
import type { DeliverableCheck } from './deliverables';
import { FileIcon } from './file-icon';
import { fileKey } from './file-key';
import { joinClasses } from './join-classes';

export const deliverableStates: Readonly<
  Record<DeliverableCheck['status'], string>
> = { ready: '있음', given: '고치기 전', missing: '아직 없음' };

interface DeliverableRowsProps {
  /** 줄을 누르면 그 파일을 연다. 대화상자에서는 넣지 않는다. */
  readonly canOpen?: boolean;
}

/** 제출할 것마다 main에 준비되었는지 보인다. */
export function DeliverableRows({ canOpen = false }: DeliverableRowsProps) {
  const { deliverables, submitTree, openFile } = useWork();
  return (
    <ul className="grid gap-0.5">
      {deliverables.map(({ label, path, file, status }) => {
        const row = (
          <>
            <FileIcon path={file ?? path} />
            <span className="min-w-0 flex-1 truncate">
              {label}{' '}
              <span className="text-(length:--ade-m) text-(--ade-muted)">
                {path}
              </span>
            </span>
            <span
              className={joinClasses(
                'flex shrink-0 items-center gap-1 text-(length:--ade-m)',
                status === 'ready' ? 'text-(--ade-add)' : 'text-(--ade-muted)',
              )}
            >
              {status === 'ready' && <IconCheck size={14} aria-hidden />}
              {deliverableStates[status]}
            </span>
          </>
        );
        const style = 'flex min-h-8 w-full items-center gap-2 px-2 text-left';
        return (
          <li key={label}>
            {canOpen && file && submitTree !== undefined ? (
              <button
                type="button"
                onClick={() => openFile(fileKey(submitTree, file))}
                className={style + ' rounded-[8px] hover:bg-(--ade-hover)'}
              >
                {row}
              </button>
            ) : (
              <div className={style}>{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
