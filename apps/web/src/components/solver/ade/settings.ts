import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { z } from 'zod';

const settingsSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  text: z.enum(['0.93', '1', '1.12', '1.25']),
  code: z.enum(['0.9', '1', '1.15', '1.3']),
});
export type Settings = z.infer<typeof settingsSchema>;
export type Theme = 'light' | 'dark';

const KEY = 'sphinx.studio.settings';
const defaults: Settings = { theme: 'system', text: '1', code: '1' };

export function parseSettings(stored: string | null): Settings {
  if (!stored) {
    return defaults;
  }
  try {
    const parsed = settingsSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : defaults;
  } catch {
    // 다른 값이 들어 있으면 기본값을 쓴다.
    return defaults;
  }
}

function watchDark(notify: () => void): () => void {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  dark.addEventListener('change', notify);
  return () => dark.removeEventListener('change', notify);
}

export function useSettings(): {
  readonly settings: Settings;
  readonly theme: Theme;
  readonly change: (next: Partial<Settings>) => void;
} {
  const [settings, setSettings] = useState(defaults);
  // 서버에서 그린 화면과 어긋나지 않게 저장한 값은 화면을 연 뒤에 읽는다.
  useEffect(() => setSettings(parseSettings(localStorage.getItem(KEY))), []);
  const isSystemDark = useSyncExternalStore(
    watchDark,
    () => matchMedia('(prefers-color-scheme: dark)').matches,
    () => false,
  );
  const change = useCallback((next: Partial<Settings>) => {
    setSettings((current) => {
      const changed = { ...current, ...next };
      localStorage.setItem(KEY, JSON.stringify(changed));
      return changed;
    });
  }, []);
  const theme =
    settings.theme === 'system'
      ? isSystemDark
        ? 'dark'
        : 'light'
      : settings.theme;
  return { settings, theme, change };
}
