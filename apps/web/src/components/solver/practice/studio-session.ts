import {
  workspaceProvider,
  type WorkspaceProvider,
  type WorkspaceStatus,
} from '@project-c/contracts';
import type { PracticeLink } from './use-practice-link';

const assistants = {
  raon: {
    name: 'RAON',
    icon: 'orca',
    detail: '별도 로그인 없이 raon-1-mini 사용',
  },
  antigravity: {
    name: 'Antigravity',
    icon: 'antigravity',
    detail: 'CLI에서 내 Google 계정으로 로그인',
  },
  codex: { name: 'Codex', icon: 'codex', detail: '내 계정으로 Codex CLI 사용' },
  claude: {
    name: 'Claude Code',
    icon: 'claude',
    detail: '내 계정으로 Claude Code CLI 사용',
  },
  pi: {
    name: 'Pi',
    icon: 'vsc',
    detail: '별도 로그인 없이 파일 수정과 명령 실행까지 맡기기',
  },
} as const;

export function activeProvider(
  current: Pick<PracticeLink['current'], 'provider'>,
  attempt: Pick<WorkspaceStatus, 'provider'>,
) {
  const parsed = workspaceProvider.safeParse(
    current.provider ?? attempt.provider,
  );
  return parsed.success ? parsed.data : null;
}

export function nativeProvider(provider: WorkspaceProvider | null) {
  return provider === 'codex' || provider === 'claude';
}

/** 우리 서버를 거치는 AI는 응시자가 로그인하지 않는다. */
export function needsLogin(provider: WorkspaceProvider | null) {
  return provider !== null && provider !== 'raon' && provider !== 'pi';
}

export function studioAssistant(provider: WorkspaceProvider | null) {
  if (!provider) return null;
  const info = assistants[provider];
  return {
    ...info,
    label: info.name + (nativeProvider(provider) ? ' CLI' : ' 프롬프트'),
    placeholder: info.name + '에게 작업을 요청하세요',
  };
}

// 이전 실행기는 도구 목록을 보내지 않는다. 해당 이미지에서 지원하던 선택지만 유지한다.
export function studioChoices(providers?: WorkspaceProvider[]) {
  const supported: WorkspaceProvider[] = providers ?? ['raon', 'antigravity'];
  return supported.map((provider) => ({ provider, ...assistants[provider] }));
}

export function loginUrl(
  provider: WorkspaceProvider,
  url: string,
): string | null {
  try {
    const link = new URL(url);
    if (
      link.protocol !== 'https:' ||
      link.username ||
      link.password ||
      link.port
    )
      return null;
    const host = link.hostname;
    const allowed =
      (provider === 'antigravity' &&
        (host === 'accounts.google.com' ||
          host === 'antigravity.google' ||
          host.endsWith('.antigravity.google'))) ||
      (provider === 'codex' &&
        ['auth.openai.com', 'chatgpt.com'].includes(host)) ||
      (provider === 'claude' &&
        ['claude.ai', 'console.anthropic.com', 'platform.claude.com'].includes(
          host,
        ));
    return allowed ? link.href : null;
  } catch {
    return null;
  }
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
