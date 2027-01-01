import { HelperText } from '../ui/layout';
import styles from './tool-picker.module.css';

export type AgentTool = 'claude-code' | 'codex';

export const TOOL_NAMES: Readonly<Record<AgentTool, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
};

const TOOLS: readonly AgentTool[] = ['claude-code', 'codex'];

interface ToolPickerProps {
  /** 아직 고르지 않았으면 null이다. */
  readonly value: AgentTool | null;
  readonly onChange: (tool: AgentTool) => void;
}

export function ToolPicker({ value, onChange }: ToolPickerProps) {
  return (
    <fieldset>
      <legend className={`label-field ${styles.legend}`}>사용할 AI 도구</legend>
      <div className={styles.options}>
        {TOOLS.map((tool) => (
          <label key={tool}>
            <input
              type="radio"
              name="tool"
              value={tool}
              checked={tool === value}
              onChange={() => onChange(tool)}
            />
            <span>
              <strong>{TOOL_NAMES[tool]}</strong>
              <small>RAON</small>
            </span>
          </label>
        ))}
      </div>
      <HelperText>두 도구 모두 RAON이 답변하고 코드를 작성합니다.</HelperText>
    </fieldset>
  );
}
