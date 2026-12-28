import Image from 'next/image';
import { AppIcon } from '@/components/solver/desktop-art';

export const APPS = ['slack', 'files', 'orca', 'vsc'] as const;
export type App = (typeof APPS)[number];
export const TITLES = {
  slack: 'Slack',
  files: 'Finder',
  orca: 'Orca',
  vsc: '공지문',
};
export function Artwork({ app }: { readonly app: App }) {
  if (app === 'vsc') {
    return (
      <Image
        src="/yeoul/notice.svg"
        width={56}
        height={56}
        alt=""
        unoptimized
        draggable={false}
      />
    );
  }
  return <AppIcon app={app} />;
}
