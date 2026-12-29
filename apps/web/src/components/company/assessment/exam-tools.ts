import type { ExamTools } from '@project-c/contracts';

export const DEFAULT_TOOLS: ExamTools = {
  assistant: 'choice',
  'claude-code': null,
  codex: null,
};

export const CHAT_LABELS: Record<ExamTools['assistant'], string> = {
  choice: '응시자 선택 (모의 응답 또는 Raon)',
  example: '모의 응답만',
  'raon-1-mini': 'Raon 1 Mini만',
  off: '사용 안 함',
};

export function describeTools(tools: ExamTools): string {
  const allowed = [
    tools.assistant !== 'off' &&
      '시험 내 AI 대화 · ' + CHAT_LABELS[tools.assistant],
    tools['claude-code'] && 'Claude Code · ' + tools['claude-code'],
    tools.codex && 'Codex · ' + tools.codex,
  ].filter(Boolean);
  return allowed.join(' / ') || '사용 안 함';
}
