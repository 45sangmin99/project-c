import type { WorkspaceStatus } from '@project-c/contracts';
import type { PracticeLink } from './use-practice-link';

export function activeProvider(
  current: Pick<PracticeLink['current'], 'provider'>,
  attempt: Pick<WorkspaceStatus, 'provider'>,
) {
  const name = current.provider ?? attempt.provider;
  return name === 'antigravity' || name === 'raon' ? name : null;
}

export function studioAssistant(provider: ReturnType<typeof activeProvider>) {
  if (!provider) return null;
  const personal = provider === 'antigravity';
  const name = personal ? 'Antigravity' : 'RAON';
  return {
    name,
    icon: personal ? ('antigravity' as const) : ('orca' as const),
    label: name + ' 프롬프트',
    placeholder: name + '에게 작업을 요청하세요',
  };
}

export const defaultWidths = { left: 27, right: 26 };
export type Side = keyof typeof defaultWidths;

export function resizePanel(
  widths: typeof defaultWidths,
  side: Side,
  value: number,
) {
  const other = side === 'left' ? 'right' : 'left';
  const size = Math.max(21, Math.min(value, 35, 62 - widths[other]));
  return { ...widths, [side]: size };
}
