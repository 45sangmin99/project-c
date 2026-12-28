const WALLPAPERS = [
  { src: '/yeoul/sequoia.jpg', ratio: 2000 / 1104 },
  { src: '/yeoul/sequoia-sunrise.jpg', ratio: 16 / 9 },
] as const;

export type Wallpaper = (typeof WALLPAPERS)[number];

export function selectWallpaper(): Wallpaper {
  return WALLPAPERS[Math.floor(Math.random() * WALLPAPERS.length)];
}
