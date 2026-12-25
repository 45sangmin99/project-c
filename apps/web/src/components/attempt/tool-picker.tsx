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
              <small>본인 계정으로 로그인합니다</small>
            </span>
          </label>
        ))}
      </div>
      <HelperText>도구 사용 비용은 본인 계정에 청구됩니다.</HelperText>
    </fieldset>
  );
}
