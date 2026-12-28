import { connection } from 'next/server';
import {
  selectWallpaper,
  type Wallpaper,
} from '@/components/solver/mac-desktop/wallpaper';
export type { Wallpaper };

export async function chooseWallpaper(): Promise<Wallpaper> {
  await connection();
  return selectWallpaper();
}
