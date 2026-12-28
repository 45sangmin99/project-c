import { chooseWallpaper } from '@/app/(focus)/prototype/yeoul/wallpaper';
import { Landing } from './_landing/landing';

export const metadata = {
  title: 'Sphinx',
  description:
    'AI와 함께 실무 문제를 풀고, 풀이 과정에서 드러난 여섯 가지 역량을 확인하세요.',
};

export default async function Home() {
  const wallpaper = await chooseWallpaper();
  return <Landing wallpaper={wallpaper} />;
}
