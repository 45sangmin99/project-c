import { SpinxIntro } from './spinx-intro';
import { chooseWallpaper } from './wallpaper';
import type { Metadata, Viewport } from 'next';
import { Experience } from './experience';
import './yeoul.css';

export const viewport: Viewport = {
  interactiveWidget: 'resizes-content',
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'AI 업무 체험 · AI 백준',
  description: 'AI와 함께 업무를 해결하고 내 풀이를 돌아보세요.',
};

export default async function YeoulPage() {
  const wallpaper = await chooseWallpaper();
  return (
    <SpinxIntro>
      <Experience wallpaper={wallpaper} />
    </SpinxIntro>
  );
}
