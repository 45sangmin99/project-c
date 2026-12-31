import { IconMathPi } from '@tabler/icons-react';
import { AppIcon } from '../desktop-art';
import { activeProvider, studioAssistant } from '../practice/studio-session';
import { useConversation, useWork } from './ade-context';

/** 이 응시에서 고른 AI의 그림과 이름 */
export function useAssistant() {
  const { attempt } = useWork();
  const { link } = useConversation();
  const provider = activeProvider(link.current, attempt);
  return { provider, info: studioAssistant(provider) };
}

export function AssistantIcon({ size = 16 }: { readonly size?: number }) {
  const { provider, info } = useAssistant();
  // 기존 화면은 Pi에 VS Code 그림을 쓴다. 여기서는 헷갈리지 않게 이름을 뜻하는 기호로 보인다.
  if (provider === 'pi') {
    return <IconMathPi size={size} aria-hidden />;
  }
  return <AppIcon app={info?.icon ?? 'orca'} size={size} />;
}
