import type { WorkspaceAction } from '@project-c/contracts';
import { useRef, type TextareaHTMLAttributes } from 'react';

type Target = { path?: string; slot?: number };
export type EditorEvents = Pick<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'onInput' | 'onBlur' | 'onPaste'
>;
type Report = (action: WorkspaceAction) => void;
const count = (text: string): number => Array.from(text).length;

// 시작과 종료 사이의 공통 접두·접미사를 제외한다. 키 이벤트, 내용, 선택 범위는 전송하지 않는다.
export function changedCharacters(
  before: string,
  after: string,
): { added: number; removed: number } {
  let start = 0,
    tail = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  )
    start++;
  while (
    start + tail < before.length &&
    start + tail < after.length &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  return {
    added: count(after.slice(start, after.length - tail)),
    removed: count(before.slice(start, before.length - tail)),
  };
}

export function useEditorEvidence(report?: Report) {
  const active = useRef<{
    target: Target;
    original: string;
    field: HTMLTextAreaElement;
  } | null>(null);
  function finish(): void {
    const edit = active.current;
    active.current = null;
    if (edit)
      report?.({
        action: 'edit.end',
        ...edit.target,
        ...changedCharacters(edit.original, edit.field.value),
      });
  }
  function bind(target: Target, original: string): EditorEvents {
    if (!report) return {};
    return {
      onInput(event) {
        const field = event.currentTarget;
        if (active.current?.field !== field) {
          finish();
          active.current = { target, field, original };
          report({ action: 'edit.start', ...target });
        }
        const native = event.nativeEvent;
        if (
          native instanceof InputEvent &&
          (native.inputType === 'historyUndo' ||
            native.inputType === 'historyRedo')
        )
          report({
            action:
              native.inputType === 'historyUndo' ? 'edit.undo' : 'edit.redo',
            ...target,
          });
      },
      onBlur: finish,
      onPaste(event) {
        if (!event.currentTarget.readOnly && !event.defaultPrevented)
          report({
            action: 'paste',
            ...target,
            characters: count(event.clipboardData.getData('text/plain')),
          });
      },
    };
  }
  return { finish, bind };
}
