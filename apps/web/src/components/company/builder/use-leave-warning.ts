import { useEffect } from 'react';

const QUESTION =
  '저장하지 않은 내용이 있습니다. 나가면 사라집니다. 저장하지 않고 나갈까요?';

/** 이 화면을 떠나게 하는 링크인지. 새 창으로 열거나 같은 화면 안에서 움직이는 것은 빼놓는다. */
function isLeaving(event: MouseEvent): boolean {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  ) {
    return false;
  }
  const link = event.target.closest('a');
  return (
    link !== null &&
    link.href !== '' &&
    !link.hasAttribute('download') &&
    link.target !== '_blank' &&
    link.href.split('#')[0] !== location.href.split('#')[0]
  );
}

/** 저장하지 않은 내용이 있을 때 링크, 브라우저의 뒤로 가기, 새로고침으로 나가려 하면 먼저 묻는다. */
export function useLeaveWarning(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const warnUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Link가 화면을 바꾸기 전에 막아야 해서 내려가는 단계에서 듣는다.
    const warnLink = (event: MouseEvent) => {
      if (isLeaving(event) && !confirm(QUESTION)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const warnBack = (event: NavigateEvent) => {
      if (
        event.navigationType === 'traverse' &&
        event.cancelable &&
        event.destination.sameDocument &&
        !confirm(QUESTION)
      ) {
        event.preventDefault();
      }
    };
    // 이 API가 없는 브라우저에서는 뒤로 가기만 묻지 못한다.
    const history = 'navigation' in window ? window.navigation : undefined;
    addEventListener('beforeunload', warnUnload);
    document.addEventListener('click', warnLink, true);
    history?.addEventListener('navigate', warnBack);
    return () => {
      removeEventListener('beforeunload', warnUnload);
      document.removeEventListener('click', warnLink, true);
      history?.removeEventListener('navigate', warnBack);
    };
  }, [isDirty]);
}
