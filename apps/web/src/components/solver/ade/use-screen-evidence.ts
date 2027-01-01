import type { WorkspaceInput } from '@project-c/contracts';
import { useEffect } from 'react';

/** 전체 화면이 풀리거나 다른 창으로 간 것을 응시 기록에 남기고 알린다. 기존 풀이 화면과 같은 기록이다. */
export function useScreenEvidence(
  send: (message: WorkspaceInput) => boolean,
  notify: (text: string) => void,
  isTrial = false,
): void {
  useEffect(() => {
    const report = (
      action:
        'fullscreen.exit' | 'tab.hidden' | 'focus.lost' | 'focus.returned',
    ) => send({ type: 'web.action', data: { action } });
    const screen = () => {
      if (!document.fullscreenElement) {
        report('fullscreen.exit');
        if (!isTrial)
          notify('전체화면이 해제됐습니다. 풀이 시간은 계속 흐릅니다.');
      }
    };
    const visibility = () => {
      if (document.hidden) {
        report('tab.hidden');
        if (!isTrial)
          notify(
            '다른 탭으로 이동했거나 창을 최소화했습니다. 풀이 시간은 계속 흐릅니다.',
          );
      }
    };
    const blur = () => report('focus.lost');
    const focus = () => report('focus.returned');
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    document.addEventListener('fullscreenchange', screen);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', focus);
      document.removeEventListener('fullscreenchange', screen);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [send, notify, isTrial]);
}
