import Image from 'next/image';
import { AppIcon } from '@/components/solver/desktop-art';
import { APP_NAMES } from '@/components/solver/windows';

export const APPS = ['slack', 'files', 'orca', 'vsc'] as const;
export type App = (typeof APPS)[number];
export const TITLES = {
  slack: 'Slack',
  files: 'Finder',
  orca: APP_NAMES.orca,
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
