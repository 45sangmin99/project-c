import { z } from 'zod';
import { ALL_APPS, DOCK } from './icons';
import type { DockId } from './icons';

const positionSchema = z.union([
  z.enum(['left', 'right', 'full']),
  z.object({
    left: z.number(),
    top: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
  }),
]);
const windowSchema = z.object({
  id: z.enum(ALL_APPS),
  position: positionSchema.optional(),
  restore: positionSchema.optional(),
  isHidden: z.boolean().optional(),
  file: z.string().optional(),
  isWorkFolder: z.boolean().optional(),
  isDirect: z.boolean().optional(),
});
export type WindowState = z.infer<typeof windowSchema>;
export type WindowView = Pick<
  WindowState,
  'file' | 'isWorkFolder' | 'isDirect'
>;

const stackSchema = z
  .array(windowSchema)
  .max(DOCK.length)
  .refine(
    (stack) =>
      stack.every((win) => win.id !== 'settings') &&
      new Set(stack.map((win) => win.id)).size === stack.length,
  );
const preferencesSchema = z.object({
  preferred: z.enum(['agent', 'claude']),
  pinned: z
    .array(z.enum(DOCK))
    .refine((ids) => new Set(ids).size === ids.length),
  startup: stackSchema.nullable(),
});
const desktopSchema = z.object({
  preferences: preferencesSchema,
  last: stackSchema,
});

export type Preferences = z.infer<typeof preferencesSchema>;
export const DEFAULTS: Preferences = {
  preferred: 'agent',
  pinned: [...DOCK],
  startup: null,
};
export const INITIAL: WindowState[] = [{ id: 'chat' }, { id: 'brief' }];
const DESKTOP_KEY = 'ai-baekjoon:desktop:1024:layout:v1';

export function readLayout(raw: string | null): {
  preferences: Preferences;
  stack: WindowState[];
} {
  if (raw) {
    try {
      const { preferences, last } = desktopSchema.parse(JSON.parse(raw));
      return { preferences, stack: preferences.startup ?? last };
    } catch {
      // A malformed layout must never prevent opening a saved assignment.
    }
  }
  return { preferences: DEFAULTS, stack: INITIAL };
}

export function loadLayout(): ReturnType<typeof readLayout> {
  return readLayout(localStorage.getItem(DESKTOP_KEY));
}

export function saveLayout(
  preferences: Preferences,
  stack: WindowState[],
): void {
  const last = stack.filter((win) => win.id !== 'settings');
  localStorage.setItem(DESKTOP_KEY, JSON.stringify({ preferences, last }));
}

export function moveApp(pinned: DockId[], id: DockId, to: number): DockId[] {
  if (!pinned.includes(id) || to < 0 || to >= pinned.length) {
    return pinned;
  }
  const result = pinned.filter((app) => app !== id);
  result.splice(to, 0, id);
  return result;
}
