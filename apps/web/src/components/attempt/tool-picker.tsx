import { HelperText } from '../ui/layout';
import styles from './tool-picker.module.css';

const TOOLS = [
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
] as const;

export type AgentTool = (typeof TOOLS)[number]['value'];

interface ToolPickerProps {
  readonly value: AgentTool;
  readonly onChange: (tool: AgentTool) => void;
}

export function ToolPicker({ value, onChange }: ToolPickerProps) {
  return (
    <fieldset>
      <legend className={`label-field ${styles.legend}`}>사용할 AI 도구</legend>
      <div className={styles.options}>
        {TOOLS.map((tool) => (
          <label key={tool.value}>
            <input
              type="radio"
              name="tool"
              value={tool.value}
              checked={tool.value === value}
              onChange={() => onChange(tool.value)}
            />
            <span>
              <strong>{tool.label}</strong>
              <small>본인 계정으로 로그인합니다</small>
            </span>
          </label>
        ))}
      </div>
      <HelperText>도구 사용 비용은 본인 계정에 청구됩니다.</HelperText>
    </fieldset>
  );
}
